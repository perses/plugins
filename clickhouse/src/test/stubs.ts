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

import type { DatasourceStore } from '@perses-dev/plugin-system';

import type { ClickHouseClient, ClickHouseQueryParams, ClickHouseQueryResponse } from '../model/click-house-client';
import type { SchemaSource } from '../model/use-schema';

/** stubResponse builds the response of a query from its columns, as `[name, type]` pairs, and its rows. */
export function stubResponse(
  columns: Array<[name: string, type: string]>,
  rows: unknown[][] = [],
  extra: Partial<ClickHouseQueryResponse> = {},
): ClickHouseQueryResponse {
  return { columns: columns.map(([name, type]) => ({ name, type })), rows, truncated: false, ...extra };
}

export interface StubClient extends ClickHouseClient {
  /** The statements the client was asked to run, in order. */
  statements: () => string[];
}

/**
 * stubClient returns a client answering each query with what `respond` returns for its statement. A thrown error
 * fails the query.
 */
export function stubClient(respond: (sql: string) => ClickHouseQueryResponse): StubClient {
  const queries: ClickHouseQueryParams[] = [];
  return {
    query: async (params) => {
      queries.push(params);
      return respond(params.query);
    },
    healthCheck: async () => true,
    statements: () => queries.map((params) => params.query),
  };
}

/** stubDatasourceStore returns a datasource store whose datasources all have the given client. */
export function stubDatasourceStore(client: unknown): DatasourceStore {
  return {
    getDatasource: vi.fn(),
    getDatasourceClient: vi.fn(async () => client),
    listDatasourceSelectItems: vi.fn(async () => []),
    getLocalDatasources: vi.fn(),
    setLocalDatasources: vi.fn(),
    getSavedDatasources: vi.fn(),
    setSavedDatasources: vi.fn(),
  } as unknown as DatasourceStore;
}

/** A table of a stubbed datasource: its columns, as `[name, type]` pairs, and the values of some of them. */
export interface StubTable {
  database: string;
  name: string;
  columns: Array<[name: string, type: string]>;
  /** Rows, in the order of the columns, a sample of the table returns. */
  rows?: unknown[][];
  /** Values, with their number of rows, by expression. */
  values?: Record<string, Array<[value: string, rows: number]>>;
  /** Keys of the map columns, as `[column, key]` pairs. */
  mapKeys?: Array<[column: string, key: string]>;
}

/**
 * stubSchemaClient returns a client answering the queries reading the schema of a datasource: its tables, their
 * columns, the keys of their maps and the values of their columns. `defaultDatabase` is the one of the datasource.
 */
export function stubSchemaClient(tables: StubTable[], defaultDatabase: string): StubClient {
  const tableOf = (sql: string): StubTable | undefined =>
    tables.find((table) => sql.includes(`\`${table.name}\``) || sql.includes(`table = '${table.name}'`));
  return stubClient((sql) => {
    if (sql.includes('FROM system.tables')) {
      return stubResponse(
        [
          ['database', 'String'],
          ['name', 'String'],
          ['engine', 'String'],
          ['total_rows', 'Nullable(UInt64)'],
          ['total_bytes', 'Nullable(UInt64)'],
          ['comment', 'String'],
          ['sorting_key', 'String'],
          ['is_default', 'UInt8'],
        ],
        tables.map((table) => [
          table.database,
          table.name,
          'MergeTree',
          '1200',
          '4096',
          '',
          '',
          table.database === defaultDatabase ? 1 : 0,
        ]),
      );
    }
    const table = tableOf(sql);
    if (sql.includes('FROM system.columns')) {
      return stubResponse(
        [
          ['name', 'String'],
          ['type', 'String'],
          ['comment', 'String'],
          ['is_in_sorting_key', 'UInt8'],
          ['is_in_partition_key', 'UInt8'],
        ],
        (table?.columns ?? []).map(([name, type]) => [name, type, '', 0, 0]),
      );
    }
    if (sql.includes('AS map_key')) {
      return stubResponse(
        [
          ['map_column', 'String'],
          ['map_key', 'String'],
          ['rows', 'UInt64'],
          ['is_numeric', 'UInt8'],
        ],
        (table?.mapKeys ?? []).map(([column, key]) => [column, key, '10', 0]),
      );
    }
    if (sql.includes('AS sampled')) {
      const expression = /SELECT (.*) AS sampled FROM/.exec(sql)?.[1] ?? '';
      return stubResponse(
        [
          ['value', 'String'],
          ['rows', 'UInt64'],
        ],
        (table?.values?.[expression] ?? []).map(([value, rows]) => [value, String(rows)]),
      );
    }
    return stubResponse(table?.columns ?? [], table?.rows ?? []);
  });
}

/** stubSchemaSource returns the datasource the schema hooks read, with the given client. */
export function stubSchemaSource(client: ClickHouseClient): SchemaSource {
  return { selector: { kind: 'ClickHouseDatasource' }, client };
}

/** The tables of the OpenTelemetry Collector, with a few of their columns, and a table of another database. */
export const OTEL_TABLES: StubTable[] = [
  {
    database: 'otel',
    name: 'otel_logs',
    columns: [
      ['Timestamp', 'DateTime64(9)'],
      ['TraceId', 'String'],
      ['SeverityText', 'LowCardinality(String)'],
      ['SeverityNumber', 'UInt8'],
      ['ServiceName', 'LowCardinality(String)'],
      ['Body', 'String'],
      ['LogAttributes', 'Map(LowCardinality(String), String)'],
    ],
    rows: [['2026-12-04 10:00:00.000000000', 'abc', 'INFO', 9, 'checkout', 'Order placed', { 'order.id': '42' }]],
    values: {
      ServiceName: [
        ['checkout', 120],
        ['frontend', 80],
      ],
      'arrayJoin(mapKeys(LogAttributes))': [['order.id', 40]],
      "LogAttributes['order.id']": [['42', 1]],
    },
    mapKeys: [['LogAttributes', 'order.id']],
  },
  {
    database: 'otel',
    name: 'otel_traces',
    columns: [
      ['Timestamp', 'DateTime64(9)'],
      ['TraceId', 'String'],
      ['SpanId', 'String'],
      ['SpanName', 'LowCardinality(String)'],
      ['ServiceName', 'LowCardinality(String)'],
      ['Duration', 'UInt64'],
      ['SpanAttributes', 'Map(LowCardinality(String), String)'],
    ],
    values: { SpanName: [['GET /api/cart', 12]] },
    mapKeys: [['SpanAttributes', 'http.method']],
  },
  {
    database: 'geo',
    name: 'cities',
    columns: [
      ['name', 'String'],
      ['population', 'UInt64'],
    ],
  },
];
