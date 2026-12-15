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

import { stubClient, stubResponse } from '../test/stubs';
import type { ColumnInfo, TableInfo, TimeScope } from './schema';
import {
  listRollupValues,
  rollupTableOf,
  rollupValuesQuery,
  columnExpression,
  detectSignal,
  detectTimeColumn,
  guessSignal,
  isDateTimeType,
  isTextType,
  listColumns,
  listMapKeys,
  listTables,
  listValues,
  mapKeyExpression,
  parseTableName,
  sampleQuery,
  tableQueryName,
} from './schema';

function columns(...definitions: Array<[name: string, type: string, isInSortingKey?: boolean]>): ColumnInfo[] {
  return definitions.map(([name, type, isInSortingKey = false]) => ({
    name,
    type,
    comment: '',
    isInSortingKey,
    isInPartitionKey: false,
  }));
}

function named(...names: string[]): ColumnInfo[] {
  return columns(...names.map((name): [string, string] => [name, 'String']));
}

const TIME: TimeScope = {
  column: 'Timestamp',
  range: { start: new Date('2026-12-04T10:00:00.500Z'), end: new Date('2026-12-04T11:00:00.500Z') },
};

describe('table and column names', () => {
  it('reads the table of a query', () => {
    expect(parseTableName('otel_logs')).toEqual({ name: 'otel_logs' });
    expect(parseTableName('otel.otel_logs')).toEqual({ database: 'otel', name: 'otel_logs' });
    expect(parseTableName('otel logs')).toBeUndefined();
    expect(parseTableName('')).toBeUndefined();
    expect(parseTableName(undefined)).toBeUndefined();
  });

  it('names a table without its database when it is the one of the datasource', () => {
    const table = { database: 'otel', name: 'otel_logs', engine: 'MergeTree', comment: '', sortingKey: '' };

    expect(tableQueryName({ ...table, isInDefaultDatabase: true })).toBe('otel_logs');
    expect(tableQueryName({ ...table, isInDefaultDatabase: false })).toBe('otel.otel_logs');
  });

  it('quotes the names that are not plain identifiers', () => {
    expect(columnExpression('ServiceName')).toBe('ServiceName');
    expect(columnExpression('__otel_materialized_k8s.pod.name')).toBe('`__otel_materialized_k8s.pod.name`');
    expect(mapKeyExpression('SpanAttributes', "http.route's")).toBe(String.raw`SpanAttributes['http.route\'s']`);
  });
});

describe('detectTimeColumn', () => {
  it('prefers the usual names, then the sorting key', () => {
    expect(
      detectTimeColumn(columns(['StartTimeUnix', 'DateTime'], ['TimeUnix', 'DateTime'], ['Value', 'Float64'])),
    ).toBe('TimeUnix');
    expect(
      detectTimeColumn(
        columns(['created_at', 'DateTime'], ['event_at', "DateTime64(3, 'UTC')", true], ['day', 'Date']),
      ),
    ).toBe('event_at');
    expect(detectTimeColumn(columns(['inserted', 'Nullable(DateTime)'], ['name', 'String']))).toBe('inserted');
  });

  it('tells when a table has no time', () => {
    // A day can not be compared with the bounds of a time range.
    expect(detectTimeColumn(columns(['day', 'Date'], ['name', 'String']))).toBeUndefined();
    // A column named like a time column is not one unless it holds date/times.
    expect(detectTimeColumn(columns(['timestamp', 'UInt64'], ['name', 'String']))).toBeUndefined();
  });
});

describe('column types', () => {
  it('tells the date/times and the texts apart from the other types', () => {
    expect(isDateTimeType("Nullable(DateTime64(3, 'UTC'))")).toBe(true);
    expect(isDateTimeType('Date32')).toBe(false);
    expect(isTextType('LowCardinality(String)')).toBe(true);
    expect(isTextType("Enum8('a' = 1)")).toBe(true);
    expect(isTextType('UInt8')).toBe(false);
    expect(isTextType('Map(String, String)')).toBe(false);
  });
});

describe('signals', () => {
  it('recognizes the OpenTelemetry tables from their columns', () => {
    expect(detectSignal(named('Timestamp', 'TraceId', 'SpanId', 'SpanName', 'Duration'))).toBe('traces');
    expect(detectSignal(named('Timestamp', 'TraceId', 'SpanId', 'Body', 'SeverityNumber'))).toBe('logs');
    expect(detectSignal(named('MetricName', 'TimeUnix', 'Value'))).toBe('metrics');
    expect(detectSignal(named('Timestamp', 'SampleType', 'FunctionNames', 'TraceId', 'SpanId'))).toBe('profiles');
    expect(detectSignal(named('id', 'name'))).toBeUndefined();
  });

  it('guesses what a table holds from its name', () => {
    expect(guessSignal('otel_logs')).toBe('logs');
    expect(guessSignal('otel_traces_trace_id_ts')).toBe('traces');
    expect(guessSignal('otel_metrics_gauge')).toBe('metrics');
    expect(guessSignal('otel_profiles')).toBe('profiles');
    expect(guessSignal('cities')).toBeUndefined();
  });
});

describe('schema queries', () => {
  it('lists the tables, without the ones of ClickHouse itself', async () => {
    const client = stubClient(() =>
      stubResponse(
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
        [
          ['otel', 'otel_logs', 'MergeTree', '313761', '27829862', 'Logs', 'ServiceName, Timestamp', 1],
          ['other', 'logs_mv', 'MaterializedView', null, null, '', '', 0],
        ],
      ),
    );

    expect(await listTables(client)).toEqual([
      {
        database: 'otel',
        name: 'otel_logs',
        engine: 'MergeTree',
        rows: 313761,
        bytes: 27829862,
        comment: 'Logs',
        sortingKey: 'ServiceName, Timestamp',
        isInDefaultDatabase: true,
      },
      {
        database: 'other',
        name: 'logs_mv',
        engine: 'MaterializedView',
        rows: undefined,
        bytes: undefined,
        comment: '',
        sortingKey: '',
        isInDefaultDatabase: false,
      },
    ]);
    expect(client.statements()[0]).toContain(
      "WHERE database NOT IN ('system', 'INFORMATION_SCHEMA', 'information_schema')",
    );
  });

  it('lists the columns of a table of the datasource database, or of another one', async () => {
    const client = stubClient(() =>
      stubResponse(
        [
          ['name', 'String'],
          ['type', 'String'],
          ['comment', 'String'],
          ['is_in_sorting_key', 'UInt8'],
          ['is_in_partition_key', 'UInt8'],
        ],
        [['Timestamp', 'DateTime64(9)', 'Time of the log', 1, 1]],
      ),
    );

    expect(await listColumns(client, { name: 'otel_logs' })).toEqual([
      {
        name: 'Timestamp',
        type: 'DateTime64(9)',
        comment: 'Time of the log',
        isInSortingKey: true,
        isInPartitionKey: true,
      },
    ]);
    await listColumns(client, { database: "o'tel", name: 'otel_logs' });

    expect(client.statements()[0]).toContain("WHERE database = currentDatabase() AND table = 'otel_logs'");
    expect(client.statements()[1]).toContain(String.raw`WHERE database = 'o\'tel' AND table = 'otel_logs'`);
  });

  it('lists the keys of the map columns from the rows of the time range', async () => {
    const client = stubClient(() =>
      stubResponse(
        [
          ['map_column', 'String'],
          ['map_key', 'String'],
          ['rows', 'UInt64'],
          ['is_numeric', 'UInt8'],
        ],
        [
          ['SpanAttributes', 'http.method', '900', 0],
          ['SpanAttributes', 'http.status_code', '850', 1],
          // Keys whose values are all empty are neither.
          ['ResourceAttributes', 'service.name', '800', null],
        ],
      ),
    );

    expect(
      await listMapKeys(
        client,
        { database: 'otel', name: 'otel_traces' },
        ['ResourceAttributes', 'SpanAttributes'],
        TIME,
      ),
    ).toEqual([
      { column: 'SpanAttributes', key: 'http.method', isNumeric: false },
      { column: 'SpanAttributes', key: 'http.status_code', isNumeric: true },
      { column: 'ResourceAttributes', key: 'service.name', isNumeric: false },
    ]);
    const numeric = "if(toString(v) = '', NULL, isNotNull(toFloat64OrNull(toString(v))))";
    expect(client.statements()[0]).toBe(
      [
        'SELECT entry.1 AS map_column, entry.2 AS map_key, count() AS rows, min(entry.3) AS is_numeric',
        `FROM (SELECT arrayJoin(arrayConcat(arrayMap((k, v) -> ('ResourceAttributes', k, ${numeric}), mapKeys(ResourceAttributes), mapValues(ResourceAttributes)), arrayMap((k, v) -> ('SpanAttributes', k, ${numeric}), mapKeys(SpanAttributes), mapValues(SpanAttributes)))) AS entry`,
        '  FROM (SELECT ResourceAttributes, SpanAttributes FROM `otel`.`otel_traces` WHERE Timestamp >= toDateTime(1796378400) AND Timestamp <= toDateTime(1796382001) LIMIT 100000))',
        'GROUP BY map_column, map_key',
        'ORDER BY rows DESC, map_column, map_key',
        'LIMIT 500',
      ].join('\n'),
    );
    // A table without map columns is not queried.
    expect(await listMapKeys(client, { name: 'otel_traces' }, [])).toEqual([]);
    expect(client.statements()).toHaveLength(1);
  });

  it('lists the most frequent values of an expression', async () => {
    const client = stubClient(() =>
      stubResponse(
        [
          ['value', 'String'],
          ['rows', 'UInt64'],
        ],
        [
          ['checkout', '120'],
          [null, '3'],
        ],
      ),
    );

    expect(await listValues(client, { name: 'otel_traces' }, "SpanAttributes['http.method']")).toEqual([
      { value: 'checkout', rows: 120 },
      { value: '', rows: 3 },
    ]);
    expect(client.statements()[0]).toContain(
      "FROM (SELECT SpanAttributes['http.method'] AS sampled FROM `otel_traces`  LIMIT 100000)",
    );
  });

  it('reads the suggestions from the rows meeting the conditions of the fields set before', async () => {
    const client = stubClient(() => stubResponse([['value', 'String']]));
    await listValues(client, { name: 'otel_traces' }, 'SpanName', TIME, undefined, [
      "ServiceName = 'cart'",
      'Duration > 1',
    ]);
    await listMapKeys(client, { name: 'otel_traces' }, ['SpanAttributes'], undefined, undefined, [
      "ServiceName = 'cart'",
    ]);
    expect(client.statements()[0]).toContain(
      "WHERE Timestamp >= toDateTime(1796378400) AND Timestamp <= toDateTime(1796382001) AND (ServiceName = 'cart') AND (Duration > 1) LIMIT 100000",
    );
    expect(client.statements()[1]).toContain(
      "FROM (SELECT SpanAttributes FROM `otel_traces` WHERE (ServiceName = 'cart') LIMIT 100000)",
    );
  });

  it('reads the most recent rows of a table that has a time column', () => {
    expect(sampleQuery({ name: 'otel_logs' }, 50, TIME)).toBe(
      [
        'SELECT * FROM `otel_logs`',
        'WHERE Timestamp >= toDateTime(1796378400) AND Timestamp <= toDateTime(1796382001)',
        'ORDER BY Timestamp DESC',
        'LIMIT 50',
      ].join('\n'),
    );
    expect(sampleQuery({ database: 'geo', name: 'cities' }, 10)).toBe('SELECT * FROM `geo`.`cities`\nLIMIT 10');
  });
});

function rollupInfo(database: string, name: string, isInDefaultDatabase: boolean): TableInfo {
  return {
    database,
    name,
    engine: 'SummingMergeTree',
    comment: '',
    sortingKey: '',
    isInDefaultDatabase,
  };
}

describe('rollup tables', () => {
  it('finds the table in which ClickStack counts the values of a table', () => {
    const tables = [
      rollupInfo('default', 'otel_logs_kv_rollup_15m', true),
      rollupInfo('otel', 'otel_traces_kv_rollup_15m', false),
    ];
    expect(rollupTableOf(tables, { name: 'otel_logs' })).toEqual({
      database: 'default',
      name: 'otel_logs_kv_rollup_15m',
    });
    expect(rollupTableOf(tables, { database: 'otel', name: 'otel_traces' })).toEqual({
      database: 'otel',
      name: 'otel_traces_kv_rollup_15m',
    });
    expect(rollupTableOf(tables, { name: 'otel_traces' })).toBeUndefined();
  });

  it('reads the values of a column or of a key of a map from a rollup table', async () => {
    const rollup = { database: 'default', name: 'otel_logs_kv_rollup_15m' };
    expect(rollupValuesQuery(rollup, 'ServiceName', TIME)).toBe(
      [
        'SELECT Value AS value, sum(count) AS rows',
        'FROM `default`.`otel_logs_kv_rollup_15m`',
        "WHERE ColumnIdentifier = 'NativeColumn' AND Key = 'ServiceName' AND Timestamp >= toStartOfFifteenMinutes(toDateTime(1796378400)) AND Timestamp <= toDateTime(1796382001)",
        'GROUP BY value',
        'ORDER BY rows DESC, value',
        'LIMIT 100',
      ].join('\n'),
    );
    expect(rollupValuesQuery(rollup, "LogAttributes['user.id']")).toContain(
      "WHERE ColumnIdentifier = 'LogAttributes' AND Key = 'user.id'",
    );
    // An expression is not counted by the rollup.
    expect(rollupValuesQuery(rollup, 'lower(Body)')).toBeUndefined();

    const client = stubClient(() =>
      stubResponse(
        [
          ['value', 'String'],
          ['rows', 'UInt64'],
        ],
        [['cart', '12']],
      ),
    );
    expect(await listRollupValues(client, rollup, 'ServiceName')).toEqual([{ value: 'cart', rows: 12 }]);
    expect(await listRollupValues(client, rollup, 'lower(Body)')).toEqual([]);
    expect(client.statements()).toHaveLength(1);
  });
});
