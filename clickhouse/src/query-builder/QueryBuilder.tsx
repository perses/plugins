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

import { Stack, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { useEvent, VariableContext } from '@perses-dev/plugin-system';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useContext, useRef, useState } from 'react';

import { DraftTextField } from '../components/DraftTextField';
import { useQueryView } from '../components/query-view';
import type { ClickHouseDatasourceSelectValue } from '../model/click-house-selectors';
import type { ColumnInfo, MapKey } from '../model/schema';
import { columnExpression, isDateTimeType, parseTableName } from '../model/schema';
import {
  columnsQueryOptions,
  useColumns,
  useMapKeys,
  useSchemaSource,
  useTables,
  useTimeScope,
} from '../model/use-schema';
import { AggregationRows } from './AggregationRows';
import { DEFAULT_LOG_LIMIT } from './build-query';
import type { BuilderSchema } from './builder-schema';
import { columnOptions, groupOptions, suggestionConditions, tableOptions, variableOptions } from './builder-schema';
import { FilterRows } from './FilterRows';
import { createBuilder, KIND_SIGNALS } from './presets';
import type { ClickHouseQueryBuilderSpec, QueryBuilderKind } from './query-builder-types';
import { SuggestInput, SuggestListInput } from './SuggestInput';

const NO_COLUMNS: ColumnInfo[] = [];
const NO_KEYS: MapKey[] = [];

export interface QueryBuilderProps {
  /** The kind of query to write. */
  kind: QueryBuilderKind;
  /** Datasource of the query: its tables and columns are suggested. */
  datasource: ClickHouseDatasourceSelectValue | undefined;
  value: ClickHouseQueryBuilderSpec;
  onChange: (next: ClickHouseQueryBuilderSpec) => void;
  isReadonly?: boolean;
}

// Removes the settings that are left empty, so that the saved state only holds what was set.
function withoutEmpty(builder: ClickHouseQueryBuilderSpec): ClickHouseQueryBuilderSpec {
  const next: ClickHouseQueryBuilderSpec = { ...builder };
  for (const key of ['filters', 'aggregations', 'groupBy', 'columns'] as const) {
    if (next[key]?.length === 0) delete next[key];
  }
  if (!next.timeColumn?.trim()) delete next.timeColumn;
  if (next.limit === undefined) delete next.limit;
  return next;
}

function tableHelperText(name: string, isValid: boolean, isMissing: boolean, error: Error | null): string | undefined {
  if (name !== '' && !isValid) return 'Expected a table name: "table" or "database.table".';
  if (isMissing) return 'This table was not found in the datasource.';
  if (error) return `The tables of the datasource could not be listed. ${error.message}`;
  return undefined;
}

/**
 * QueryBuilder writes a query from a few choices: the table, the filters, the values to compute and the columns to
 * group by. It suggests the tables, columns, keys of the attributes and values found in the datasource, with the
 * OpenTelemetry tables first, while accepting any expression. The suggestions of a field follow the fields above it:
 * the keys and the values suggested are the ones of the rows meeting the filters set before.
 */
export function QueryBuilder(props: QueryBuilderProps): ReactElement {
  const { kind, datasource, value, onChange, isReadonly } = props;
  const queryClient = useQueryClient();
  const source = useSchemaSource(datasource);
  const tables = useTables(source);
  const table = parseTableName(value.table);
  const columns = useColumns(source, table);
  const time = useTimeScope(value.timeColumn?.trim() || undefined);
  const mapKeys = useMapKeys(source, table, columns.data, time, suggestionConditions(value.filters ?? []));
  // The variables of the dashboard: a filter can match the values selected in one of them.
  const variables = useContext(VariableContext);

  const tableColumns = columns.data ?? NO_COLUMNS;
  const tableMapKeys = mapKeys.data ?? NO_KEYS;
  const schema: BuilderSchema = {
    source,
    table,
    time,
    columns: tableColumns,
    mapKeys: tableMapKeys,
    columnOptions: columnOptions(tableColumns, tableMapKeys),
    variableOptions: variableOptions(Object.keys(variables?.state ?? {})),
    isLoading: columns.isFetching || mapKeys.isFetching,
  };
  const isTable = kind === 'time-series' && value.format === 'table';
  // A graph draws time series: the format is only offered there to bring a table back to time series.
  const view = useQueryView();
  const hasFormat = kind === 'time-series' && (view !== 'graph' || isTable);
  const isTableMissing = table !== undefined && columns.isSuccess && tableColumns.length === 0;

  const update = (changes: Partial<ClickHouseQueryBuilderSpec>): void =>
    onChange(withoutEmpty({ ...value, ...changes }));

  // The table being selected, until its columns are read, and the request reading them.
  const [pendingTable, setPendingTable] = useState<string>();
  const tableRequest = useRef(0);

  // A new table gets the query that suits its columns: the settings of the previous one name other columns. The
  // columns are read first: the builder is the one of that moment, and a table selected since then wins.
  const applyTable = useEvent((request: number, name: string, found: ColumnInfo[]): void => {
    if (request !== tableRequest.current) return;
    setPendingTable(undefined);
    onChange(createBuilder(kind, name, found, { format: value.format, limit: value.limit }));
  });

  const handleTableChange = (name: string): void => {
    const next = name.trim();
    if (next === (pendingTable ?? value.table)) return;
    tableRequest.current += 1;
    const request = tableRequest.current;
    const ref = parseTableName(next);
    if (ref === undefined || source.client === undefined) {
      applyTable(request, next, NO_COLUMNS);
      return;
    }
    setPendingTable(next);
    queryClient
      .fetchQuery(columnsQueryOptions(source, ref))
      .catch(() => NO_COLUMNS)
      .then((found) => applyTable(request, next, found));
  };

  const handleLimitChange = (text: string): void => {
    const limit = Number(text);
    update({ limit: text.trim() !== '' && Number.isInteger(limit) && limit > 0 ? limit : undefined });
  };

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <SuggestInput
          label="Table"
          value={pendingTable ?? value.table}
          options={tableOptions(tables.data ?? [], KIND_SIGNALS[kind])}
          isLoading={tables.isFetching || pendingTable !== undefined}
          onChange={handleTableChange}
          isReadonly={isReadonly}
          placeholder="Select a table"
          error={(value.table !== '' && table === undefined) || isTableMissing}
          helperText={tableHelperText(value.table, table !== undefined, isTableMissing, tables.error)}
          sx={{ flex: '2 1 0' }}
        />
        <SuggestInput
          label="Time column"
          value={value.timeColumn ?? ''}
          options={tableColumns
            .filter((column) => isDateTimeType(column.type))
            .map((column) => ({ value: columnExpression(column.name), hint: column.type }))}
          isLoading={columns.isFetching}
          onChange={(timeColumn) => update({ timeColumn })}
          isReadonly={isReadonly}
          // The spans of the OpenTelemetry tables have a "Timestamp": a trace search is always filtered on the time.
          placeholder={kind === 'traces' ? 'Timestamp' : 'None'}
          helperText={
            value.timeColumn || kind === 'traces'
              ? undefined
              : 'Without it, the rows are not filtered on the time range.'
          }
          sx={{ flex: '1 1 0' }}
        />
        {hasFormat ? (
          <ToggleButtonGroup
            exclusive
            size="small"
            color="primary"
            aria-label="Format of the result"
            value={value.format ?? 'time_series'}
            onChange={(_event, format: ClickHouseQueryBuilderSpec['format'] | null) => {
              // Clicking the selected format again must not unselect it.
              if (format !== null && !isReadonly) update({ format });
            }}
            sx={{ flexShrink: 0, height: 37 }}
          >
            <ToggleButton value="time_series">Time series</ToggleButton>
            <ToggleButton value="table">Table</ToggleButton>
          </ToggleButtonGroup>
        ) : null}
      </Stack>
      <FilterRows
        filters={value.filters ?? []}
        schema={schema}
        onChange={(filters) => update({ filters })}
        isReadonly={isReadonly}
      />
      {kind === 'time-series' ? (
        <>
          <AggregationRows
            aggregations={value.aggregations ?? []}
            schema={schema}
            onChange={(aggregations) => update({ aggregations })}
            isReadonly={isReadonly}
          />
          <Stack direction="row" spacing={1.5} alignItems="flex-start">
            <SuggestListInput
              label="Group by"
              value={value.groupBy ?? []}
              options={groupOptions(tableColumns, tableMapKeys)}
              isLoading={schema.isLoading}
              onChange={(groupBy) => update({ groupBy })}
              isReadonly={isReadonly}
              placeholder={isTable ? 'One row for all the rows' : 'One series for all the rows'}
            />
            {isTable ? (
              <DraftTextField
                label="Limit"
                type="number"
                value={value.limit === undefined ? '' : String(value.limit)}
                onChange={handleLimitChange}
                placeholder="None"
                isReadonly={isReadonly}
                fullWidth={false}
                sx={{ width: 140, flexShrink: 0 }}
              />
            ) : null}
          </Stack>
        </>
      ) : null}
      {kind === 'logs' ? (
        <Stack direction="row" spacing={1.5} alignItems="flex-start">
          <SuggestListInput
            label="Columns"
            value={value.columns ?? []}
            options={schema.columnOptions}
            isLoading={schema.isLoading}
            onChange={(selected) => update({ columns: selected })}
            isReadonly={isReadonly}
            placeholder="All the columns of the table"
          />
          <DraftTextField
            label="Limit"
            type="number"
            value={value.limit === undefined ? '' : String(value.limit)}
            onChange={handleLimitChange}
            placeholder={String(DEFAULT_LOG_LIMIT)}
            isReadonly={isReadonly}
            fullWidth={false}
            sx={{ width: 140, flexShrink: 0 }}
          />
        </Stack>
      ) : null}
    </Stack>
  );
}
