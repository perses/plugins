// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import { Box, Typography } from '@mui/material';
import type { FormatOptions, TableCellConfigs, TableColumnConfig, TableFeatures } from '@perses-dev/components';
import { formatValue, Table, transformData, useChartsTheme, useSelection } from '@perses-dev/components';
import { useSelectionItemActions } from '@perses-dev/dashboards';
import type { ActionOptions, PanelData, PanelProps, VariableStateMap } from '@perses-dev/plugin-system';
import { CalculationsMap, replaceVariablesInString, useAllVariableValues } from '@perses-dev/plugin-system';
import type { JsonData, QueryDataType, TimeSeriesData } from '@perses-dev/spec';
import type { PaginationState, Row, RowSelectionState, SortingState } from '@tanstack/react-table';
import type { ReactElement } from 'react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { CellSettings, ColumnSettings, TableOptions } from '../models';
import { evaluateConditionalFormatting } from '../models';
import { resolveTags } from '../models/tag-colors';
import { buildRawTableData, getTablePanelQueryMode } from '../table-data-utils';
import { EmbeddedPanel } from './EmbeddedPanel';
import { TagsCell } from './TagsCell';

type FilterableValue = string | number;

function isFilterableValue(value: unknown): value is FilterableValue {
  return typeof value === 'string' || typeof value === 'number';
}

function parseNumericCellValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function isPanelData(value: unknown): value is PanelData<QueryDataType> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as { definition?: unknown; data?: unknown };
  return candidate.definition !== undefined && candidate.data !== undefined;
}

function createSyntheticPanelData(value: unknown, columnName: string): PanelData<TimeSeriesData> | undefined {
  const numericValue = parseNumericCellValue(value);
  if (numericValue === undefined) {
    return undefined;
  }

  const now = Date.now();
  return {
    definition: {
      kind: 'TimeSeriesQuery',
      spec: { plugin: { kind: 'PrometheusTimeSeriesQuery', spec: { query: '' } } },
    },
    data: {
      timeRange: { start: new Date(now), end: new Date(now) },
      stepMs: 1,
      series: [{ name: columnName, values: [[now, numericValue]], labels: {} }],
    },
  };
}

function getGaugeNumericValue(value: unknown): number | undefined {
  if (isPanelData(value)) {
    const series = (value.data as TimeSeriesData)?.series;
    const firstSeries = series?.[0];
    if (!firstSeries?.values?.length) {
      return undefined;
    }
    const calc = CalculationsMap['last-number'];
    if (typeof calc !== 'function') {
      return undefined;
    }
    const calculatedValue = calc(firstSeries.values);
    return typeof calculatedValue === 'number' ? calculatedValue : undefined;
  }

  return parseNumericCellValue(value);
}

interface GaugeRange {
  min: number;
  max: number;
}

function InlineGaugeCellWithRange({
  value,
  range,
  fillColor,
  format,
}: {
  value?: number;
  range?: GaugeRange;
  fillColor?: string;
  format?: ColumnSettings['format'];
}): ReactElement {
  if (value === undefined) {
    return <></>;
  }

  let percent = 0;
  if (range !== undefined) {
    if (range.max === range.min) {
      percent = 100;
    } else {
      percent = ((value - range.min) / (range.max - range.min)) * 100;
    }
  }
  percent = Math.max(0, Math.min(100, percent));

  const trackColor = 'rgba(127,127,127,0.20)';

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', width: '100%', gap: 1 }}>
      <Box sx={{ flexGrow: 1, borderRadius: 1, backgroundColor: trackColor, height: 24, overflow: 'hidden' }}>
        <Box
          sx={{
            width: `${percent}%`,
            height: '100%',
            backgroundColor: fillColor ?? 'success.main',
            borderRadius: 1,
          }}
        />
      </Box>
      <Typography variant="body2" sx={{ minWidth: 52, textAlign: 'right' }}>
        {format ? formatValue(value, format) : value.toFixed(2)}
      </Typography>
    </Box>
  );
}

function resolveGaugeFillColor(
  value: unknown,
  globalCellSettings: CellSettings[],
  columnCellSettings: CellSettings[] | undefined,
): string | undefined {
  let cellConfig = evaluateConditionalFormatting(value, globalCellSettings);
  if (columnCellSettings?.length) {
    const columnCellConfig = evaluateConditionalFormatting(value, columnCellSettings);
    if (columnCellConfig) {
      cellConfig = columnCellConfig;
    }
  }
  return cellConfig?.backgroundColor ?? cellConfig?.textColor;
}

function generateCellContentConfig(
  column: ColumnSettings,
  gaugeRange?: GaugeRange,
  globalCellSettings: CellSettings[] = [],
  categoricalPalette: string[] = [],
): Pick<TableColumnConfig<Record<string, unknown>>, 'cellDescription' | 'cell'> {
  const plugin = column.plugin;
  if (plugin !== undefined) {
    return {
      cell: (ctx): ReactElement => {
        const cellValue = ctx.getValue();
        if (plugin.kind === 'GaugeChart') {
          const gaugeValue = getGaugeNumericValue(cellValue);
          const gaugeFillColor = resolveGaugeFillColor(gaugeValue, globalCellSettings, column.cellSettings);
          return (
            <InlineGaugeCellWithRange
              value={gaugeValue}
              range={gaugeRange}
              fillColor={gaugeFillColor}
              format={plugin.spec?.format ?? column.format}
            />
          );
        }
        const panelData = isPanelData(cellValue) ? cellValue : createSyntheticPanelData(cellValue, column.name);
        if (!panelData) return <></>;
        return <EmbeddedPanel kind={plugin.kind} spec={plugin.spec} queryResults={[panelData]} />;
      },
      cellDescription: column.cellDescription ? (): string => `${column.cellDescription}` : (): string => '', // disable hover text
    };
  }

  if (column.tags !== undefined) {
    return {
      cell: (ctx): ReactElement => (
        <TagsCell
          tags={resolveTags(ctx.getValue(), column, globalCellSettings, categoricalPalette)}
          align={column.align}
        />
      ),
      // Show the raw value on hover, as the tags can be cut off when they don't fit in the cell
      cellDescription: column.cellDescription
        ? (): string => `${column.cellDescription}`
        : (ctx): string => {
            const value = ctx.getValue();
            return value === null || value === undefined ? '' : String(value);
          },
    };
  }

  return {
    cell: (ctx): ReactElement | string => {
      const cellValue = ctx.getValue<ReactElement | string | number>();
      return typeof cellValue === 'number' && column.format
        ? formatValue(cellValue, column.format)
        : (cellValue as ReactElement | string);
    },
    cellDescription: column.cellDescription ? (): string => `${column.cellDescription}` : undefined, // TODO: variable rendering + cell value
  };
}

/*
 * Generate column config from column definitions, if a column has multiple definitions, the first one will be used.
 * If column is hidden, return undefined.
 * If column do not have a definition, return a default column config.
 */
function generateColumnConfig(
  name: string,
  columnSettings: ColumnSettings[],
  allVariables: VariableStateMap,
  gaugeRangeByColumn: Record<string, GaugeRange>,
  globalCellSettings: CellSettings[] = [],
  cellConfigs: TableCellConfigs = {},
  defaultEnableSorting = false,
  categoricalPalette: string[] = [],
  enableFiltering = false,
): TableColumnConfig<Record<string, unknown>> | undefined {
  for (const column of columnSettings) {
    if (column.name === name) {
      if (column.hide) {
        return undefined;
      }

      const { name, header, headerDescription, enableSorting, width, align, dataLink } = column;
      const modifiedDataLink = dataLink
        ? { ...dataLink, url: replaceVariablesInString(dataLink.url, allVariables) }
        : undefined;

      return {
        accessorKey: name,
        header: header ?? name,
        headerDescription,
        enableSorting: enableSorting ?? defaultEnableSorting,
        width,
        align,
        dataLink: modifiedDataLink,
        ...buildColumnFilteringConfig({
          name,
          column,
          cellConfigs,
          globalCellSettings,
          categoricalPalette,
          enableFiltering,
        }),
        ...generateCellContentConfig(column, gaugeRangeByColumn[name], globalCellSettings, categoricalPalette),
      };
    }
  }

  return {
    accessorKey: name,
    header: name,
    enableSorting: defaultEnableSorting,
    ...(enableFiltering ? buildFilteringConfig(name, undefined, cellConfigs) : {}),
  };
}

type ColumnFilteringConfig = Pick<
  TableColumnConfig<Record<string, unknown>>,
  'enableColumnFilter' | 'getUniqueValues' | 'filterFn'
>;

function getDisplayValue(val: FilterableValue, format: FormatOptions | undefined): FilterableValue {
  if (typeof val === 'number' && format) {
    return formatValue(val, format);
  }
  return val;
}

function buildColumnFilteringConfig({
  name,
  column,
  cellConfigs,
  globalCellSettings,
  categoricalPalette,
  enableFiltering,
}: {
  name: string;
  column: ColumnSettings;
  cellConfigs: TableCellConfigs;
  globalCellSettings: CellSettings[];
  categoricalPalette: string[];
  enableFiltering: boolean;
}): Partial<ColumnFilteringConfig> {
  if (!enableFiltering || column.plugin !== undefined) {
    return {};
  }
  if (column.tags !== undefined) {
    return buildTagsFilteringConfig(name, column, globalCellSettings, categoricalPalette);
  }
  return buildFilteringConfig(name, column.format, cellConfigs);
}

function buildFilteringConfig(
  columnName: string,
  format: FormatOptions | undefined,
  cellConfigs: TableCellConfigs,
): ColumnFilteringConfig {
  const toDisplayValue = (val: FilterableValue): FilterableValue => getDisplayValue(val, format);

  return {
    enableColumnFilter: true,
    getUniqueValues: (row: Record<string, unknown>, index: number): FilterableValue[] => {
      const cellConfig = cellConfigs[`${index}_${columnName}`];
      const val = cellConfig?.text ?? row[columnName];
      if (val === '') {
        return [];
      }
      if (isFilterableValue(val)) {
        return [toDisplayValue(val)];
      }
      return [];
    },
    filterFn: (
      row: Row<TableFeatures, Record<string, unknown>>,
      _columnId: string,
      filterValue: FilterableValue[],
    ): boolean => {
      const cellConfig = cellConfigs[`${row.index}_${columnName}`];
      const val = cellConfig?.text ?? row.original[columnName];

      return isFilterableValue(val) && filterValue.includes(toDisplayValue(val));
    },
  };
}

function buildTagsFilteringConfig(
  columnName: string,
  column: ColumnSettings,
  globalCellSettings: CellSettings[],
  categoricalPalette: string[],
): ColumnFilteringConfig {
  const getLabels = (val: unknown): string[] =>
    resolveTags(val, column, globalCellSettings, categoricalPalette).map((t) => t.label);

  return {
    enableColumnFilter: true,
    getUniqueValues: (row: Record<string, unknown>): string[] =>
      getLabels(row[columnName]).filter((label) => label !== ''),
    filterFn: (
      row: Row<TableFeatures, Record<string, unknown>>,
      _columnId: string,
      filterValue: FilterableValue[],
    ): boolean => getLabels(row.original[columnName]).some((label) => filterValue.includes(label)),
  };
}

export function getTablePanelQueryOptions(spec: TableOptions): { mode: 'instant' | 'range' } {
  // if any cell renders a panel plugin, perform a range query instead of an instant query
  return {
    mode: getTablePanelQueryMode(spec),
  };
}

export type TableProps = PanelProps<TableOptions, TimeSeriesData | JsonData>;

export function TablePanel({ contentDimensions, spec, queryResults }: TableProps): ReactElement | null {
  const allVariables = useAllVariableValues();

  const selectionEnabled = spec.selection?.enabled ?? false;
  const { selectionMap, setSelection, clearSelection } = useSelection<Record<string, unknown>, string>();

  const itemActionsConfig = spec.actions ? (spec.actions as ActionOptions) : undefined;
  const itemActionsListConfig =
    itemActionsConfig?.enabled && itemActionsConfig.displayWithItem ? itemActionsConfig.actionsList : [];

  const { getItemActionButtons, confirmDialog, actionButtons } = useSelectionItemActions({
    actions: itemActionsListConfig,
    variableState: allVariables,
  });

  const dataRef = useRef<Array<Record<string, unknown>>>([]);

  // Convert selectionMap to TanStack's RowSelectionState format
  const rowSelection = useMemo((): RowSelectionState => {
    const result: RowSelectionState = {};
    selectionMap.forEach((_, id) => {
      result[id] = true;
    });
    return result;
  }, [selectionMap]);

  const handleRowSelectionChange = useCallback(
    (newRowSelection: RowSelectionState) => {
      const newSelection: Array<{ id: string; item: Record<string, unknown> }> = [];
      for (const [id, isSelected] of Object.entries(newRowSelection)) {
        if (isSelected) {
          const index = parseInt(id, 10);
          if (dataRef.current[index] !== undefined) {
            newSelection.push({ id, item: dataRef.current[index] });
          }
        }
      }

      if (newSelection.length === 0) {
        clearSelection();
      } else {
        setSelection(newSelection);
      }
    },
    [setSelection, clearSelection],
  );

  // TODO: handle other query types
  const rawData: Array<Record<string, unknown>> = useMemo(() => {
    // Transform query results to a tabular format using shared utility
    return buildRawTableData(queryResults, spec);
  }, [queryResults, spec]);

  // Transform will be applied by their orders on the original data
  const data = useMemo(() => transformData(rawData, spec.transforms ?? []), [rawData, spec.transforms]);

  const keys: string[] = useMemo(() => {
    const result: string[] = [];

    for (const entry of data) {
      for (const key of Object.keys(entry)) {
        if (!result.includes(key)) {
          result.push(key);
        }
      }
    }

    // Include column names from columnSettings so that columns with no data
    // are still extended with undefined for cellSettings evaluation (e.g. N/A for null)
    for (const col of spec.columnSettings ?? []) {
      if (!result.includes(col.name)) {
        result.push(col.name);
      }
    }

    return result;
  }, [data, spec.columnSettings]);

  const gaugeRangeByColumn = useMemo(() => {
    const result: Record<string, GaugeRange> = {};

    for (const key of keys) {
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;

      for (const row of data) {
        const numericValue = getGaugeNumericValue(row[key]);
        if (numericValue === undefined) {
          continue;
        }
        min = Math.min(min, numericValue);
        max = Math.max(max, numericValue);
      }

      if (min !== Number.POSITIVE_INFINITY && max !== Number.NEGATIVE_INFINITY) {
        result[key] = { min, max };
      }
    }

    return result;
  }, [data, keys]);

  // Generate columns and map each column accessor to its settings index and data key
  // Theme categorical palette, used by the tags 'palette' color mode
  const chartsTheme = useChartsTheme();
  const categoricalPalette = useMemo((): string[] => {
    const palette: unknown = chartsTheme.echartsTheme.color;
    return Array.isArray(palette) ? palette.filter((color): color is string => typeof color === 'string') : [];
  }, [chartsTheme]);

  const enableFiltering = spec.enableFiltering ?? false;

  // Generate cell settings that will be used by the table to render cells (text color, background color, ...)
  const cellConfigs: TableCellConfigs = useMemo(() => {
    // If there are no cell settings globally or per column, return an empty object
    if (spec.cellSettings === undefined && !spec.columnSettings?.some((col) => col.cellSettings !== undefined)) {
      return {};
    }

    const result: TableCellConfigs = {};

    data.forEach((row, index) => {
      // Transforming key to object to extend the row with undefined values if the key is not present
      // for checking the cell config "Misc" condition with "null"
      const keysAsObj = keys.reduce<Record<string, undefined>>((acc, key) => {
        acc[key] = undefined;
        return acc;
      }, {});

      const extendRow = {
        ...keysAsObj,
        ...row,
      };

      // Generate cellConfigs for each column (including duplicates with different headers)
      for (const [key, value] of Object.entries(extendRow)) {
        const columnSetting = spec.columnSettings?.find((col) => col.name === key);

        // Tag columns resolve their colors per tag (see TagsCell), the cell itself is not formatted
        if (columnSetting?.tags !== undefined && columnSetting.plugin === undefined) {
          continue;
        }
        // First, try to get cell config from global cell settings
        let cellConfig = evaluateConditionalFormatting(value, spec.cellSettings ?? [], columnSetting);

        // Then, try to get cell config from column-specific cell settings
        if (columnSetting?.cellSettings?.length) {
          const columnCellConfig = evaluateConditionalFormatting(value, columnSetting.cellSettings, columnSetting);
          // Column-specific settings take precedence over global settings
          if (columnCellConfig) {
            cellConfig = columnCellConfig;
          }
        }

        if (cellConfig) {
          result[`${index}_${key}`] = cellConfig;
        }
      }
    });

    return result;
  }, [data, keys, spec.cellSettings, spec.columnSettings]);

  const columns: Array<TableColumnConfig<Record<string, unknown>>> = useMemo(() => {
    const columns: Array<TableColumnConfig<Record<string, unknown>>> = [];
    const customizedColumns = new Set<string>();

    // Process columnSettings if they exist
    for (const columnSetting of spec.columnSettings ?? []) {
      if (customizedColumns.has(columnSetting.name)) continue; // Skip duplicates

      const columnConfig = generateColumnConfig(
        columnSetting.name,
        spec.columnSettings ?? [],
        allVariables,
        gaugeRangeByColumn,
        spec.cellSettings ?? [],
        cellConfigs,
        spec.enableSorting ?? false,
        categoricalPalette,
        enableFiltering,
      );
      if (columnConfig !== undefined) {
        columns.push(columnConfig);
        customizedColumns.add(columnSetting.name);
      }
    }

    // Add remaining columns if defaultColumnHidden is false
    if (!spec.defaultColumnHidden) {
      for (const key of keys) {
        if (!customizedColumns.has(key)) {
          const columnConfig = generateColumnConfig(
            key,
            spec.columnSettings ?? [],
            allVariables,
            gaugeRangeByColumn,
            spec.cellSettings ?? [],
            cellConfigs,
            spec.enableSorting ?? false,
            categoricalPalette,
            enableFiltering,
          );
          if (columnConfig !== undefined) {
            columns.push(columnConfig);
          }
        }
      }
    }

    return columns;
  }, [
    keys,
    spec.columnSettings,
    spec.defaultColumnHidden,
    spec.enableSorting,
    allVariables,
    gaugeRangeByColumn,
    cellConfigs,
    spec.cellSettings,
    categoricalPalette,
    enableFiltering,
  ]);

  function generateDefaultSortingState(): SortingState {
    return (
      spec.columnSettings
        ?.filter((column) => column.sort !== undefined)
        .map((column) => {
          return {
            id: column.name,
            desc: column.sort === 'desc',
          };
        }) ?? []
    );
  }

  const [sorting, setSorting] = useState<SortingState>(generateDefaultSortingState());

  // Keep ref in sync with data for use in selection handler
  useLayoutEffect(() => {
    dataRef.current = data;
  }, [data]);

  const [pagination, setPagination] = useState<PaginationState | undefined>(
    spec.pagination ? { pageIndex: 0, pageSize: 10 } : undefined,
  );

  if (spec.pagination && !pagination) {
    setPagination({ pageIndex: 0, pageSize: 10 });
  } else if (!spec.pagination && pagination) {
    setPagination(undefined);
  }

  if (contentDimensions === undefined) {
    return null;
  }

  return (
    <Box sx={{ width: contentDimensions.width, height: contentDimensions.height }}>
      {confirmDialog}
      <Box sx={{ display: data.length ? 'block' : 'none' }}>
        <Table
          data={data}
          columns={columns}
          cellConfigs={cellConfigs}
          height={contentDimensions.height}
          width={contentDimensions.width}
          density={spec.density}
          defaultColumnWidth={spec.defaultColumnWidth}
          defaultColumnHeight={spec.defaultColumnHeight}
          sorting={sorting}
          onSortingChange={setSorting}
          pagination={pagination}
          onPaginationChange={setPagination}
          checkboxSelection={selectionEnabled}
          rowSelection={rowSelection}
          onRowSelectionChange={handleRowSelectionChange}
          getItemActions={({ id, data }) => getItemActionButtons({ id, data: data as Record<string, unknown> })}
          hasItemActions={actionButtons && actionButtons.length > 0}
        />
      </Box>
      {!data.length && (
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            height: '100%',
          }}
        >
          <Typography>No data</Typography>
        </Box>
      )}
    </Box>
  );
}
