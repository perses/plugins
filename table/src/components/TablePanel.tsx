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

import type { Theme } from '@mui/material';
import { Box, Typography, useTheme } from '@mui/material';
import type { FormatOptions, TableCellConfigs, TableColumnConfig } from '@perses-dev/components';
import { formatValue, Table, transformData, useChartsTheme, useSelection } from '@perses-dev/components';
import { useSelectionItemActions } from '@perses-dev/dashboards';
import type { ActionOptions, PanelData, PanelProps, VariableStateMap } from '@perses-dev/plugin-system';
import { CalculationsMap, replaceVariablesInString, useAllVariableValues } from '@perses-dev/plugin-system';
import type { JsonData, QueryDataType, TimeSeriesData } from '@perses-dev/spec';
import type { ColumnFiltersState, PaginationState, RowSelectionState, SortingState } from '@tanstack/react-table';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { CellSettings, ColumnSettings, TableOptions } from '../models';
import { evaluateConditionalFormatting } from '../models';
import { resolveTags } from '../models/tag-colors';
import { buildRawTableData, getTablePanelQueryMode, needsTimeSeriesExpansion } from '../table-data-utils';
import { EmbeddedPanel } from './EmbeddedPanel';
import { TagsCell } from './TagsCell';

type FilterValuesType<T> = Array<{ original: T; formatted: T }>;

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

interface ColumnFilterDropdownProps {
  allValues: FilterValuesType<string | number>;
  selectedValues: Array<string | number>;
  onFilterChange: (values: Array<string | number>) => void;
  theme: Theme;
}

function ColumnFilterDropdown({
  allValues,
  selectedValues,
  onFilterChange,
  theme,
}: ColumnFilterDropdownProps): ReactElement {
  const [searchTerm, setSearchTerm] = useState('');
  const values = [...new Set(allValues)].filter((v) => v !== null).toSorted();
  const filteredValues = searchTerm
    ? values.filter((v) => String(v.formatted).toLowerCase().includes(searchTerm.toLowerCase()))
    : values;
  if (values.length === 0) {
    return (
      <div
        data-filter-dropdown
        style={{
          width: 200,
          padding: 10,
          backgroundColor: theme.palette.background.paper,
          border: `1px solid ${theme.palette.divider}`,
          borderRadius: 4,
          boxShadow: theme.shadows[4],
        }}
      >
        <div style={{ color: theme.palette.text.secondary, fontSize: 14 }}>No values found</div>
      </div>
    );
  }

  return (
    <div
      data-filter-dropdown
      style={{
        width: 200,
        padding: 10,
        backgroundColor: theme.palette.background.paper,
        border: `1px solid ${theme.palette.divider}`,
        borderRadius: 4,
        boxShadow: theme.shadows[4],
        maxHeight: 250,
        overflowY: 'auto',
      }}
    >
      <input
        type="text"
        placeholder="Search..."
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        style={{
          width: '100%',
          padding: '6px 8px',
          marginBottom: 8,
          fontSize: 13,
          border: `1px solid ${theme.palette.divider}`,
          borderRadius: 4,
          backgroundColor: theme.palette.background.default,
          color: theme.palette.text.primary,
          boxSizing: 'border-box',
        }}
      />
      <div style={{ marginBottom: 8, fontSize: 14, fontWeight: 'bold' }}>
        <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={selectedValues.length === values.length && values.length > 0}
            onChange={(e) => onFilterChange(e.target.checked ? values.map((v) => v.original) : [])}
            style={{ marginRight: 8 }}
          />
          <span style={{ color: theme.palette.text.primary }}>Select All ({values.length})</span>
        </label>
      </div>
      <hr
        style={{
          margin: '8px 0',
          border: 'none',
          borderTop: `1px solid ${theme.palette.divider}`,
        }}
      />
      {filteredValues.map((value, index) => (
        <div key={`value-${index}`} style={{ marginBottom: 4 }}>
          <Box
            component="label"
            sx={{
              display: 'flex',
              alignItems: 'center',
              cursor: 'pointer',
              padding: '2px 0',
              borderRadius: '2px',
              '&:hover': {
                backgroundColor: theme.palette.action.hover,
              },
            }}
          >
            <input
              type="checkbox"
              checked={selectedValues.includes(value.original)}
              onChange={(e) => {
                if (e.target.checked) {
                  onFilterChange([...selectedValues, value.original]);
                } else {
                  onFilterChange(selectedValues.filter((v) => v !== value.original));
                }
              }}
              style={{ marginRight: 8 }}
            />
            <span
              style={{
                fontSize: 14,
                color: theme.palette.text.primary,
              }}
            >
              {value === null || value === undefined || value.formatted === '' ? '(empty)' : String(value.formatted)}
            </span>
          </Box>
        </div>
      ))}
    </div>
  );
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
  defaultEnableSorting = false,
  categoricalPalette: string[] = [],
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
        ...generateCellContentConfig(column, gaugeRangeByColumn[name], globalCellSettings, categoricalPalette),
      };
    }
  }

  return {
    accessorKey: name,
    header: name,
    enableSorting: defaultEnableSorting,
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
  const theme = useTheme();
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

  const filteredDataRef = useRef<Array<Record<string, unknown>>>([]);
  // Refs used to keep the filter row in sync with the table's horizontal
  const [panelContainer, setPanelContainer] = useState<HTMLDivElement | null>(null);
  const filterRowInnerRef = useRef<HTMLDivElement>(null);
  const filterCellRefs = useRef<Array<HTMLDivElement | null>>([]);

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
          if (filteredDataRef.current[index] !== undefined) {
            newSelection.push({ id, item: filteredDataRef.current[index] });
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
    return buildRawTableData(queryResults, spec, {
      expandTimeSeries: needsTimeSeriesExpansion(spec),
      queryMode: getTablePanelQueryMode(spec),
    });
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

  const columnsFormat = useMemo(() => {
    const columnsFormat: Record<string, FormatOptions> = {};
    const settings = spec?.columnSettings;
    if (settings) {
      for (let i = 0; i < settings.length; i++) {
        const { name, format } = settings[i] || {};
        if (name && format) {
          columnsFormat[name] = format;
        }
      }
    }

    return columnsFormat;
  }, [spec]);

  const columnUniqueValues = useMemo(() => {
    const uniqueValues: Record<string, FilterValuesType<string | number>> = {};

    for (const key of keys) {
      const formatOption = columnsFormat?.[key];
      uniqueValues[key] = [];
      const usedValues: Map<string, true> = new Map();
      for (const row of data) {
        const val = row[key];
        if (val === '' || val === null || val === undefined) {
          continue;
        }
        if (usedValues.get(String(val))) {
          continue;
        }

        if (typeof val === 'string' || typeof val === 'number') {
          uniqueValues[key].push({
            original: val,
            formatted: formatOption && typeof val === 'number' ? formatValue(val, formatOption) : val,
          });
          usedValues.set(String(val), true);
        }
      }
    }
    return uniqueValues;
  }, [data, keys, columnsFormat]);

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
        spec.enableSorting ?? false,
        categoricalPalette,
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
            spec.enableSorting ?? false,
            categoricalPalette,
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
    spec.cellSettings,
    categoricalPalette,
  ]);

  // Filtering state — declared before cellConfigs so filteredData is available for cell config evaluation
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);

  // filter data based on the current filters
  const filteredData = useMemo(() => {
    if (!spec.enableFiltering || columnFilters.length === 0) {
      return data;
    }

    return data.filter((row) => {
      return columnFilters.every((filter) => {
        const value = row[filter.id];
        const filterValues = filter.value as Array<string | number>;

        if (!filterValues || filterValues.length === 0) return true;

        return filterValues.includes(value as string | number);
      });
    });
  }, [data, columnFilters, spec.enableFiltering]);

  // Generate cell settings that will be used by the table to render cells (text color, background color, ...)
  const cellConfigs: TableCellConfigs = useMemo(() => {
    // If there are no cell settings globally or per column, return an empty object
    if (spec.cellSettings === undefined && !spec.columnSettings?.some((col) => col.cellSettings !== undefined)) {
      return {};
    }

    const result: TableCellConfigs = {};

    let index = 0;
    for (const row of filteredData) {
      // Transforming key to object to extend the row with undefined values if the key is not present
      // for checking the cell config "Misc" condition with "null"
      const keysAsObj = keys.reduce(
        (acc, key) => {
          acc[key] = undefined;
          return acc;
        },
        {} as Record<string, undefined>,
      );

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
      index++;
    }

    return result;
  }, [filteredData, keys, spec.cellSettings, spec.columnSettings]);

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

  const [filterAnchorEl, setFilterAnchorEl] = useState<{ [key: string]: HTMLElement | null }>({});
  const [openFilterColumn, setOpenFilterColumn] = useState<string | null>(null);

  // get selected values for a column
  const getSelectedFilterValues = (columnId: string): Array<string | number> => {
    const filter = columnFilters.find((f) => f.id === columnId);
    return filter ? (filter.value as Array<string | number>) : [];
  };

  // update column filter
  const updateColumnFilter = (columnId: string, values: Array<string | number>): void => {
    const newFilters = columnFilters.filter((f) => f.id !== columnId);
    if (values.length > 0) {
      newFilters.push({ id: columnId, value: values });
    }
    setColumnFilters(newFilters);
  };

  // Handle filter clicks
  const handleFilterClick = (event: React.MouseEvent<HTMLButtonElement>, columnId: string): void => {
    event.preventDefault();
    event.stopPropagation();

    if (openFilterColumn === columnId) {
      handleFilterClose();
      return;
    }

    setFilterAnchorEl({ ...filterAnchorEl, [columnId]: event.currentTarget });
    setOpenFilterColumn(columnId);
  };

  const handleFilterClose = useCallback((): void => {
    setFilterAnchorEl({});
    setOpenFilterColumn(null);
  }, []);

  // Close filter when clicking outside
  useEffect(() => {
    if (!openFilterColumn) return;

    const handleClick = (e: MouseEvent): void => {
      const target = e.target as Element;
      if (!target.closest('[data-filter-dropdown]') && !target.closest('button')) {
        handleFilterClose();
      }
    };

    const timer = setTimeout(() => {
      document.addEventListener('click', handleClick);
    }, 100);

    return (): void => {
      clearTimeout(timer);
      document.removeEventListener('click', handleClick);
    };
  }, [openFilterColumn, handleFilterClose]);

  // Keep ref in sync with filtered data for use in selection handler
  useLayoutEffect(() => {
    filteredDataRef.current = filteredData;
  }, [filteredData]);

  const [pagination, setPagination] = useState<PaginationState | undefined>(
    spec.pagination ? { pageIndex: 0, pageSize: 10 } : undefined,
  );

  if (spec.pagination && !pagination) {
    setPagination({ pageIndex: 0, pageSize: 10 });
  } else if (!spec.pagination && pagination) {
    setPagination(undefined);
  }

  // Sync the filter row's horizontal position with the table scroll.
  useEffect(() => {
    if (!spec.enableFiltering) {
      return;
    }

    const scrollContainer = panelContainer?.querySelector<HTMLElement>('.MuiTableContainer-root');
    const filterRowInner = filterRowInnerRef.current;

    if (!scrollContainer || !filterRowInner) {
      return;
    }

    const syncFilterRowScroll = (): void => {
      filterRowInner.style.transform = `translateX(-${scrollContainer.scrollLeft}px)`;

      setOpenFilterColumn((current) => (current === null ? current : null));
      setFilterAnchorEl((current) => (Object.keys(current).length === 0 ? current : {}));
    };

    filterRowInner.style.transform = `translateX(-${scrollContainer.scrollLeft}px)`;

    scrollContainer.addEventListener('scroll', syncFilterRowScroll, { passive: true });
    return (): void => {
      scrollContainer.removeEventListener('scroll', syncFilterRowScroll);
    };
  }, [panelContainer, spec.enableFiltering]);

  // Sync filter cell widths with the actual rendered table column widths to keep them aligned.
  useEffect(() => {
    if (!spec.enableFiltering) {
      return;
    }

    const scrollContainer = panelContainer?.querySelector<HTMLElement>('.MuiTableContainer-root');
    if (!scrollContainer) {
      return;
    }

    const syncColumnWidths = (): void => {
      const headerCells = scrollContainer.querySelectorAll<HTMLElement>('thead tr th');

      columns.forEach((_, idx) => {
        const headerCell = headerCells[idx];
        const filterCell = filterCellRefs.current[idx];
        if (!headerCell || !filterCell) {
          return;
        }

        const width = `${headerCell.getBoundingClientRect().width}px`;
        filterCell.style.width = width;
        filterCell.style.minWidth = width;
        filterCell.style.maxWidth = width;
      });
    };

    // Re-sync whenever the header row's size changes.
    const resizeObserver = new ResizeObserver(syncColumnWidths);
    // The virtualized table may render or replace its header row after this effect runs,
    // so follow the current header row instead of observing a missing or detached one.
    let headerRow: Element | null = null;
    const observeHeaderRow = (): void => {
      const currentHeaderRow = scrollContainer.querySelector('thead tr');
      if (currentHeaderRow === headerRow) {
        return;
      }
      if (headerRow) {
        resizeObserver.unobserve(headerRow);
      }
      headerRow = currentHeaderRow;
      if (headerRow) {
        resizeObserver.observe(headerRow);
      }
      syncColumnWidths();
    };

    observeHeaderRow();
    const mutationObserver = new MutationObserver(observeHeaderRow);
    mutationObserver.observe(scrollContainer, { childList: true, subtree: true });

    return (): void => {
      mutationObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, [panelContainer, spec.enableFiltering, columns]);

  if (contentDimensions === undefined) {
    return null;
  }

  if (!data?.length) {
    return (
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
    );
  }

  return (
    <div ref={setPanelContainer} style={{ display: 'contents' }}>
      {confirmDialog}
      {spec.enableFiltering && (
        <div
          style={{
            overflow: 'hidden',
            background: theme.palette.background.default,
            borderBottom: `1px solid ${theme.palette.divider}`,
            width: contentDimensions.width,
            boxSizing: 'border-box',
          }}
        >
          <div
            ref={filterRowInnerRef}
            style={{
              display: 'flex',
              width: 'max-content',
              willChange: 'transform',
            }}
          >
            {columns.map((column, idx) => {
              const filters = getSelectedFilterValues(column.accessorKey as string);
              const columnWidth = column.width || spec.defaultColumnWidth;
              const anchorEl = filterAnchorEl[column.accessorKey as string];

              return (
                <div
                  key={`column-${column.accessorKey}`}
                  ref={(el) => {
                    filterCellRefs.current[idx] = el;
                  }}
                  style={{
                    padding: '8px',
                    borderRight: idx < columns.length - 1 ? `1px solid ${theme.palette.divider}` : 'none',
                    // These are just a starting size for the first paint —
                    // the width-sync effect above overwrites them with the
                    // table's actual rendered column widths.
                    width: columnWidth,
                    minWidth: columnWidth,
                    maxWidth: columnWidth,
                    display: 'flex',
                    alignItems: 'center',
                    position: 'relative',
                    boxSizing: 'border-box',
                    flex: 'none',
                  }}
                >
                  <span
                    style={{
                      marginRight: 8,
                      fontSize: '12px',
                      color: theme.palette.text.secondary,
                      flex: 1,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {filters.length ? `${filters.length} items` : 'All'}
                  </span>
                  <button
                    onClick={(e) => {
                      handleFilterClick(e, column.accessorKey as string);
                    }}
                    style={{
                      border: `1px solid ${theme.palette.divider}`,
                      background: theme.palette.background.paper,
                      cursor: 'pointer',
                      fontSize: '12px',
                      color: filters.length ? theme.palette.primary.main : theme.palette.text.secondary,
                      padding: '4px 8px',
                      borderRadius: '4px',
                      minWidth: '20px',
                      height: '24px',
                      flexShrink: 0,
                      transition: 'all 0.2s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = theme.palette.action.hover;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = theme.palette.background.paper;
                    }}
                    type="button"
                  >
                    ▼
                  </button>

                  {openFilterColumn === column.accessorKey &&
                    anchorEl &&
                    createPortal(
                      <div
                        style={{
                          position: 'fixed',
                          top: anchorEl.getBoundingClientRect().bottom + 4,
                          left: anchorEl.getBoundingClientRect().left,
                          zIndex: theme.zIndex.modal,
                        }}
                      >
                        <ColumnFilterDropdown
                          allValues={columnUniqueValues[column.accessorKey as string] || []}
                          selectedValues={filters}
                          onFilterChange={(values) => updateColumnFilter(column.accessorKey as string, values)}
                          theme={theme}
                        />
                      </div>,
                      document.body,
                    )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <Table
        data={filteredData}
        columns={columns}
        cellConfigs={cellConfigs}
        height={spec.enableFiltering ? contentDimensions.height - 40 : contentDimensions.height}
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
    </div>
  );
}
