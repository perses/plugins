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

import type { ColumnInfo } from '../../model/schema';
import { OTEL_TABLES } from '../../test/stubs';
import type { ClickHouseExplorerQueryParams } from '../links';
import { openTableQuery, queryTabs } from './open-query';

function columnsOf(table: string): ColumnInfo[] {
  const columns = OTEL_TABLES.find(({ name }) => name === table)?.columns ?? [];
  return columns.map(([name, type]) => ({ name, type, comment: '', isInSortingKey: false, isInPartitionKey: false }));
}

describe('queryTabs', () => {
  it('offers the tabs that can read a table', () => {
    expect(queryTabs(columnsOf('otel_traces'))).toEqual(['traces', 'logs', 'graph', 'table']);
    expect(queryTabs(columnsOf('otel_logs'))).toEqual(['logs', 'graph', 'table']);
    // Without a time column, the rows can only be summarized.
    expect(queryTabs(columnsOf('cities'))).toEqual(['table']);
  });
});

describe('openTableQuery', () => {
  const data: ClickHouseExplorerQueryParams = {
    tab: 'schema',
    schema: { table: 'otel_logs' },
    queries: [],
    spanId: 'abc',
  };

  it('opens the logs tab with the query of the builder', () => {
    expect(openTableQuery(data, 'logs', 'otel_logs', columnsOf('otel_logs'), undefined)).toEqual({
      ...data,
      tab: 'logs',
      logQueries: [
        {
          kind: 'LogQuery',
          spec: {
            plugin: {
              kind: 'ClickHouseLogQuery',
              spec: {
                query: [
                  'SELECT Timestamp, Body, SeverityText, ServiceName, TraceId, LogAttributes',
                  'FROM otel_logs',
                  'WHERE $__timeFilter(Timestamp)',
                  'ORDER BY Timestamp DESC',
                  'LIMIT 1000',
                ].join('\n'),
                builder: {
                  table: 'otel_logs',
                  timeColumn: 'Timestamp',
                  columns: ['Timestamp', 'Body', 'SeverityText', 'ServiceName', 'TraceId', 'LogAttributes'],
                  filters: [{ column: 'ServiceName', operator: '=', value: '' }],
                },
              },
            },
          },
        },
      ],
    });
  });

  it('summarizes a table of another database and datasource in the table tab', () => {
    const datasource = { kind: 'ClickHouseDatasource', name: 'warehouse' } as const;
    const next = openTableQuery(data, 'table', 'geo.cities', columnsOf('cities'), datasource);

    expect(next.tab).toBe('table');
    expect(next.queries).toEqual([
      {
        kind: 'TimeSeriesQuery',
        spec: {
          plugin: {
            kind: 'ClickHouseTimeSeriesQuery',
            spec: {
              datasource,
              query: 'SELECT\n  count() AS count\nFROM geo.cities\nORDER BY count DESC',
              builder: { table: 'geo.cities', format: 'table', aggregations: [{ function: 'count' }] },
            },
          },
        },
      },
    ]);
  });

  it('searches the traces of the table, and reads them from it', () => {
    const next = openTableQuery(data, 'traces', 'archive.otel_traces', columnsOf('otel_traces'), undefined);

    expect(next.tab).toBe('traces');
    // The selected span was the one of another trace.
    expect(next.spanId).toBeUndefined();
    expect(next.traceQueries?.[0]?.spec.plugin.spec).toMatchObject({
      query: 'SELECT TraceId, Timestamp\nFROM archive.otel_traces\nWHERE $__timeFilter(Timestamp)',
      table: 'archive.otel_traces',
    });
    // The table is written even when it is the OpenTelemetry one: the datasource may read its traces from another.
    expect(
      openTableQuery(data, 'traces', 'otel_traces', columnsOf('otel_traces'), undefined).traceQueries?.[0]?.spec.plugin
        .spec,
    ).toHaveProperty('table', 'otel_traces');
  });
});
