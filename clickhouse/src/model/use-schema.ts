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

import { useDatasourceClient, useDatasourceSelectValueToSelector, useTimeRange } from '@perses-dev/plugin-system';
import type { DatasourceSelector } from '@perses-dev/spec';
import type { UseQueryOptions, UseQueryResult } from '@tanstack/react-query';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ClickHouseClient, ClickHouseQueryResponse } from './click-house-client';
import type { ClickHouseDatasourceSelectValue } from './click-house-selectors';
import { CLICKHOUSE_DATASOURCE_KIND, DEFAULT_CLICKHOUSE } from './click-house-selectors';
import type { ColumnInfo, MapKey, TableInfo, TableRef, TimeScope, ValueCount } from './schema';
import {
  isMapType,
  listColumns,
  listMapKeys,
  listRollupValues,
  listTables,
  listValues,
  rollupTableOf,
  sampleQuery,
  SCHEMA_COMMENT,
} from './schema';

// The schema of a database rarely changes while a query is written.
const SCHEMA_STALE_TIME = 5 * 60 * 1000;
const VALUES_STALE_TIME = 60 * 1000;
const KEY = 'clickhouse-schema';

/** A ClickHouse datasource whose schema is read: its selector identifies the cached answers. */
export interface SchemaSource {
  selector: DatasourceSelector;
  /** Undefined until the datasource is loaded. */
  client: ClickHouseClient | undefined;
}

/** useSchemaSource returns the client reading the schema of the datasource of a query. */
export function useSchemaSource(datasource: ClickHouseDatasourceSelectValue | undefined): SchemaSource {
  const selector = useDatasourceSelectValueToSelector(datasource ?? DEFAULT_CLICKHOUSE, CLICKHOUSE_DATASOURCE_KIND);
  const { data: client } = useDatasourceClient<ClickHouseClient>(selector);
  return { selector, client };
}

/** useTimeScope returns the time range the rows of a table are sampled from, when the table has a time column. */
export function useTimeScope(timeColumn: string | undefined): TimeScope | undefined {
  const { absoluteTimeRange } = useTimeRange();
  return timeColumn ? { column: timeColumn, range: absoluteTimeRange } : undefined;
}

// The queries are only run once the datasource is loaded: an empty answer must not be cached for it before.
function loaded<Value>(value: Value | undefined): Value {
  if (value === undefined) throw new Error('The ClickHouse datasource is not loaded yet');
  return value;
}

/**
 * withConditions reads suggestions from the rows meeting the conditions of the fields set before: when the conditions
 * can not be read, e.g. while a filter is being written, they are read from every row instead.
 */
async function withConditions<Value>(
  conditions: string[],
  signal: AbortSignal,
  read: (conditions: string[]) => Promise<Value>,
): Promise<Value> {
  if (conditions.length === 0) return read(conditions);
  try {
    return await read(conditions);
  } catch (error) {
    if (signal.aborted) throw error;
    return read([]);
  }
}

function timeScopeKey(time: TimeScope | undefined): unknown {
  return time ? [time.column, time.range.start.getTime(), time.range.end.getTime()] : null;
}

/** columnsQueryOptions describes the query reading the columns of a table, to run it from an event handler too. */
export function columnsQueryOptions(
  source: SchemaSource,
  table: TableRef | undefined,
): UseQueryOptions<ColumnInfo[], Error> {
  const { client, selector } = source;
  return {
    queryKey: [KEY, 'columns', selector, table?.database ?? null, table?.name ?? null],
    queryFn: ({ signal }) => listColumns(loaded(client), loaded(table), signal),
    enabled: client !== undefined && table !== undefined,
    staleTime: SCHEMA_STALE_TIME,
    retry: false,
  };
}

/** tablesQueryOptions describes the query listing the tables of a datasource, to run it from an event handler too. */
export function tablesQueryOptions(source: SchemaSource): UseQueryOptions<TableInfo[], Error> {
  const { client, selector } = source;
  return {
    queryKey: [KEY, 'tables', selector],
    queryFn: ({ signal }) => listTables(loaded(client), signal),
    enabled: client !== undefined,
    staleTime: SCHEMA_STALE_TIME,
    retry: false,
  };
}

/** useTables lists the tables of a datasource. */
export function useTables(source: SchemaSource): UseQueryResult<TableInfo[], Error> {
  return useQuery(tablesQueryOptions(source));
}

/** useColumns lists the columns of a table. */
export function useColumns(source: SchemaSource, table: TableRef | undefined): UseQueryResult<ColumnInfo[], Error> {
  return useQuery(columnsQueryOptions(source, table));
}

/**
 * mapKeysQueryOptions describes the query listing the keys of map columns of a table in the rows that meet the
 * conditions, to run it from an event handler too.
 */
export function mapKeysQueryOptions(
  source: SchemaSource,
  table: TableRef | undefined,
  mapColumns: string[],
  time: TimeScope | undefined,
  conditions: string[] = [],
): UseQueryOptions<MapKey[], Error> {
  const { client, selector } = source;
  return {
    queryKey: [
      KEY,
      'map-keys',
      selector,
      table?.database ?? null,
      table?.name ?? null,
      mapColumns,
      timeScopeKey(time),
      conditions,
    ],
    queryFn: ({ signal }) =>
      withConditions(conditions, signal, (applied) =>
        listMapKeys(loaded(client), loaded(table), mapColumns, time, signal, applied),
      ),
    enabled: client !== undefined && table !== undefined && mapColumns.length > 0,
    staleTime: SCHEMA_STALE_TIME,
    retry: false,
  };
}

/**
 * useMapKeys lists the keys of the map columns of a table, such as the attributes of OpenTelemetry, in the rows that
 * meet the conditions.
 */
export function useMapKeys(
  source: SchemaSource,
  table: TableRef | undefined,
  columns: ColumnInfo[] | undefined,
  time: TimeScope | undefined,
  conditions: string[] = [],
): UseQueryResult<MapKey[], Error> {
  const mapColumns = (columns ?? []).filter((column) => isMapType(column.type)).map((column) => column.name);
  return useQuery({
    ...mapKeysQueryOptions(source, table, mapColumns, time, conditions),
    placeholderData: keepPreviousData,
  });
}

/**
 * useValues lists the usual values of an expression of a table, such as a column or a key of a map column, in the
 * rows that meet the conditions.
 */
export function useValues(
  source: SchemaSource,
  table: TableRef | undefined,
  expression: string | undefined,
  time: TimeScope | undefined,
  enabled = true,
  conditions: string[] = [],
): UseQueryResult<ValueCount[], Error> {
  const { client, selector } = source;
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: [
      KEY,
      'values',
      selector,
      table?.database ?? null,
      table?.name ?? null,
      expression,
      timeScopeKey(time),
      conditions,
    ],
    queryFn: async ({ signal }) => {
      // The values counted in advance by ClickStack are read first: they are not filtered by the other fields.
      if (conditions.length === 0) {
        const tables = await queryClient.fetchQuery(tablesQueryOptions(source)).catch(() => []);
        const rollup = rollupTableOf(tables, loaded(table));
        const counted = rollup
          ? await listRollupValues(loaded(client), rollup, loaded(expression), time, signal).catch(() => [])
          : [];
        if (counted.length > 0) return counted;
      }
      return withConditions(conditions, signal, (applied) =>
        listValues(loaded(client), loaded(table), loaded(expression), time, signal, applied),
      );
    },
    enabled: enabled && client !== undefined && table !== undefined && Boolean(expression),
    staleTime: VALUES_STALE_TIME,
    retry: false,
  });
}

/** useSampleRows reads a few rows of a table. */
export function useSampleRows(
  source: SchemaSource,
  table: TableRef | undefined,
  time: TimeScope | undefined,
  limit: number,
): UseQueryResult<ClickHouseQueryResponse, Error> {
  const { client, selector } = source;
  return useQuery({
    queryKey: [KEY, 'sample', selector, table?.database ?? null, table?.name ?? null, limit, timeScopeKey(time)],
    queryFn: ({ signal }) =>
      loaded(client).query({ query: sampleQuery(loaded(table), limit, time), signal, comment: SCHEMA_COMMENT }),
    enabled: client !== undefined && table !== undefined,
    staleTime: VALUES_STALE_TIME,
    retry: false,
  });
}
