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

import { buildQuery } from './build-query';
import { formatSql, isSameStatement, parseQuery, resultLabels } from './parse-query';
import type { ClickHouseQueryBuilderSpec, QueryBuilderKind } from './query-builder-types';

function parsed(kind: QueryBuilderKind, sql: string): ClickHouseQueryBuilderSpec {
  const result = parseQuery(kind, sql);
  if ('reason' in result) throw new Error(`not parsed: ${result.reason}`);
  return result.builder;
}

function reason(kind: QueryBuilderKind, sql: string): string {
  const result = parseQuery(kind, sql);
  return 'reason' in result ? result.reason : 'parsed';
}

const FILTERS: ClickHouseQueryBuilderSpec['filters'] = [
  { column: 'ServiceName', operator: '=', value: '$service' },
  { column: 'SpanKind', operator: 'in', value: 'Server, Client' },
  { column: 'Duration', operator: '>', value: '1000' },
  { column: 'Duration / 1e6', operator: '<=', value: '60000.5' },
  { column: 'SpanName', operator: 'not contains', value: "50%_x's" },
  { column: 'SpanName', operator: 'contains', value: 'cart' },
  { column: 'SpanName', operator: 'matches', value: '^GET .*' },
  { column: 'SpanName', operator: 'not matches', value: '[$]HOME .*?' },
  { column: "ResourceAttributes['service.name']", operator: '!=', value: 'nope' },
  { column: 'StatusCode', operator: 'not in', value: 'Error, $codes' },
  { column: 'ServiceName', operator: '!=', value: '$excluded' },
  { column: 'Timestamp', operator: '>', value: '2020-01-01 00:00:00' },
  { column: 'SpanName', operator: '<', value: String.raw`back\slash` },
];

// Builders whose statements are read back into the same builder.
const ROUND_TRIPS: Array<[QueryBuilderKind, ClickHouseQueryBuilderSpec]> = [
  [
    'time-series',
    {
      table: 'otel_traces',
      timeColumn: 'Timestamp',
      filters: FILTERS,
      aggregations: [
        { function: 'rate' },
        { function: 'p95', column: 'Duration / 1e6', alias: 'p95_ms' },
        { function: 'count_distinct', column: "SpanAttributes['http.route']" },
        { function: 'max', column: 'Duration' },
        { function: 'p50', column: 'Duration' },
      ],
      groupBy: ['ServiceName', "SpanAttributes['http.request.method']", 'toString(SeverityNumber)'],
    },
  ],
  [
    'time-series',
    {
      table: 'otel.otel_traces',
      timeColumn: 'Timestamp',
      format: 'table',
      aggregations: [{ function: 'rate' }, { function: 'avg', column: 'Duration' }],
      groupBy: ['ServiceName'],
      limit: 10,
    },
  ],
  // A column named "time": the intervals are named "time_bucket".
  ['time-series', { table: 'events', timeColumn: 'time', aggregations: [{ function: 'count' }] }],
  ['time-series', { table: 'events', format: 'table', aggregations: [{ function: 'sum', column: 'bytes' }] }],
  [
    'logs',
    {
      table: 'otel_logs',
      timeColumn: 'Timestamp',
      columns: ['Timestamp', 'Body', 'SeverityText', "LogAttributes['user.id'] AS user"],
      filters: [{ column: 'ServiceName', operator: '=', value: 'cart' }],
      limit: 50,
    },
  ],
  ['logs', { table: 'otel_logs', timeColumn: 'Timestamp' }],
  ['logs', { table: 'app_logs', timeColumn: 'event_time', columns: ['message'] }],
  ['logs', { table: 'app_logs' }],
  ['traces', { table: 'otel_traces', timeColumn: 'Timestamp', filters: FILTERS }],
  ['traces', { table: 'spans', timeColumn: 'start_time' }],
  [
    'profiles',
    {
      table: 'otel_profiles',
      timeColumn: 'Timestamp',
      filters: [{ column: 'SampleType', operator: '=', value: 'samples' }],
    },
  ],
];

describe('parseQuery', () => {
  it.each(ROUND_TRIPS)('reads the %s statements of the builder back into the builder', (kind, builder) => {
    const statement = buildQuery(kind, builder);
    const read = parsed(kind, statement);
    expect(buildQuery(kind, read)).toBe(statement);
  });

  it('reads a time series query written by hand', () => {
    const sql = `select $__timeInterval(Timestamp) as t, ServiceName, count() / $__interval_s AS rps,
      avg(Duration) AS avg_Duration
    from otel_traces
    where $__timeFilter(Timestamp) and (SpanKind = 'Server') AND ServiceName IN (\${service:sqlstring})
    group by t, ServiceName
    order by t -- by time
    FORMAT JSON;`;
    expect(parsed('time-series', sql)).toEqual({
      table: 'otel_traces',
      timeColumn: 'Timestamp',
      filters: [
        { column: 'SpanKind', operator: '=', value: 'Server' },
        { column: 'ServiceName', operator: '=', value: '$service' },
      ],
      aggregations: [
        { function: 'rate', alias: 'rps' },
        { function: 'avg', column: 'Duration' },
      ],
      groupBy: ['ServiceName'],
    });
  });

  it('reads the conditions on a variable skipped when all its values are selected, and the scaled values', () => {
    const sql = `SELECT $__timeInterval(Timestamp) AS time, ServiceName, quantile(0.95)(Duration) / 1e6 AS p95
      FROM otel_traces
      WHERE $__timeFilter(Timestamp) AND $__conditionalAll(ServiceName IN (\${service:sqlstring}), $service)
      GROUP BY time, ServiceName ORDER BY time`;
    expect(parsed('time-series', sql)).toEqual({
      table: 'otel_traces',
      timeColumn: 'Timestamp',
      filters: [{ column: 'ServiceName', operator: '=', value: '$service' }],
      aggregations: [{ function: 'p95', column: 'Duration / 1e6' }],
      groupBy: ['ServiceName'],
    });
    // Only the condition the builder writes on a variable is read.
    expect(reason('time-series', 'SELECT count() FROM t WHERE $__conditionalAll(x = 1, $v)')).toMatch(/conditionalAll/);
    expect(reason('time-series', 'SELECT count() FROM t WHERE $__conditionalAll(x IN (${a:sqlstring}), $b)')).toMatch(
      /conditionalAll/,
    );
    // A count can not be scaled into its column.
    expect(reason('time-series', 'SELECT uniq(x) * 2 AS u FROM t')).toMatch(/computes values/);
  });

  it('reads a table sorted by one of its values, which comes first', () => {
    const sql = `SELECT ServiceName, count() AS spans, quantile(0.99)(Duration) AS slowest
      FROM otel_traces WHERE $__timeFilter(Timestamp) AND ServiceName ILIKE '%cart%'
      GROUP BY ServiceName ORDER BY slowest DESC LIMIT 5`;
    expect(parsed('time-series', sql)).toEqual({
      table: 'otel_traces',
      timeColumn: 'Timestamp',
      format: 'table',
      filters: [{ column: 'ServiceName', operator: 'contains', value: 'cart' }],
      aggregations: [
        { function: 'p99', column: 'Duration', alias: 'slowest' },
        { function: 'count', alias: 'spans' },
      ],
      groupBy: ['ServiceName'],
      limit: 5,
    });
  });

  it('reads the logs and the traces written by hand', () => {
    expect(
      parsed(
        'logs',
        'SELECT Timestamp, Body FROM otel_logs WHERE $__timeFilter(Timestamp) AND SeverityNumber >= 17 LIMIT 1000',
      ),
    ).toEqual({
      table: 'otel_logs',
      timeColumn: 'Timestamp',
      columns: ['Timestamp', 'Body'],
      filters: [{ column: 'SeverityNumber', operator: '>=', value: '17' }],
    });
    expect(
      parsed('traces', 'SELECT TraceId, Timestamp FROM otel_traces WHERE $__timeFilter(Timestamp) AND Duration > 1e9'),
    ).toEqual({
      table: 'otel_traces',
      timeColumn: 'Timestamp',
      filters: [{ column: 'Duration', operator: '>', value: '1e9' }],
    });
  });

  it('tells why the builder can not write a statement', () => {
    const cases: Array<[QueryBuilderKind, string, RegExp]> = [
      ['time-series', '', /empty/],
      ['time-series', 'SELECT count() FROM t WHERE a = 1 OR b = 2', /OR/],
      ['time-series', 'SELECT count() FROM (SELECT * FROM t)', /subquery/],
      ['time-series', 'SELECT count() FROM a JOIN b ON a.id = b.id', /join/],
      ['time-series', 'SELECT x, count() FROM t GROUP BY x HAVING count() > 1', /HAVING/],
      ['time-series', 'SELECT x, y FROM t', /computes values/],
      ['time-series', 'SELECT x, count() FROM t', /neither a value nor a group/],
      ['time-series', 'SELECT round(avg(x), 2) AS v FROM t', /computes values/],
      ['time-series', 'SELECT x, count() AS c FROM t GROUP BY x ORDER BY x', /highest first/],
      ['time-series', "SELECT count() FROM t WHERE name LIKE 'a%'", /LIKE/],
      ['time-series', "SELECT count() FROM t WHERE name ILIKE 'a%b'", /anywhere/],
      ['time-series', "SELECT count() FROM t WHERE x IN ('a,b')", /comma/],
      ['time-series', "SELECT count() FROM t WHERE x = '$notvariable'", /variable/],
      ['time-series', 'SELECT count() FROM t WHERE x IS NULL', /IS/],
      ['time-series', 'SELECT count() FROM t WHERE $__conditionalAll(x = 1, $v)', /conditionalAll/],
      ['time-series', 'SELECT $__timeInterval(Timestamp) AS time, count() FROM t GROUP BY time', /timeFilter/],
      [
        'time-series',
        'SELECT $__timeInterval(Timestamp) AS time, count() FROM t WHERE $__timeFilter(Timestamp) GROUP BY time LIMIT 3',
        /limit/,
      ],
      ['time-series', 'SELECT count() FROM t AS x', /single table/],
      ['logs', 'SELECT *, Body FROM otel_logs', /\* with other columns/],
      ['logs', 'SELECT * FROM otel_logs WHERE $__timeFilter(Timestamp) ORDER BY Timestamp', /most recent first/],
      ['traces', 'SELECT TraceId FROM otel_traces WHERE $__timeFilter(Timestamp)', /TraceId and the Timestamp/],
      ['traces', 'SELECT TraceId, Timestamp FROM otel_traces', /timeFilter/],
      ['profiles', 'SELECT * FROM otel_profiles', /single way/],
    ];
    for (const [kind, sql, expected] of cases) {
      expect([sql, reason(kind, sql)]).toEqual([sql, expect.stringMatching(expected)]);
    }
  });

  it('allows functions named like a keyword', () => {
    expect(parsed('time-series', 'SELECT array(1)[1] AS one, count() FROM t GROUP BY one').groupBy).toEqual([
      'array(1)[1]',
    ]);
  });
});

describe('isSameStatement', () => {
  it('compares statements whatever their spaces and the case of their keywords', () => {
    expect(isSameStatement('select a  from t\nwhere x = 1', 'SELECT a FROM t WHERE x = 1')).toBe(true);
    expect(isSameStatement("SELECT a FROM t WHERE x = 'A'", "SELECT a FROM t WHERE x = 'a'")).toBe(false);
  });
});

describe('resultLabels', () => {
  it('returns the columns of a query that are neither its time nor a value', () => {
    expect(
      resultLabels(`SELECT $__timeInterval(Timestamp) AS time, ServiceName, SpanAttributes['http.method'] AS method,
        \`k8s.pod\`, count() / $__interval_s AS rps, countIf(StatusCode = 'Error') AS errors, 1 AS one
        FROM otel_traces GROUP BY time, ServiceName, method, \`k8s.pod\``),
    ).toEqual(['ServiceName', 'method', 'k8s.pod']);
    expect(resultLabels('not a query')).toEqual([]);
  });
});

describe('formatSql', () => {
  it('lays a statement out as the builder writes it', () => {
    expect(
      formatSql(
        'select $__timeInterval(Timestamp) as time, ServiceName, count() as n from otel_traces where $__timeFilter(Timestamp) and ServiceName in (${service:sqlstring}) and Duration between 1 and 2 group by time, ServiceName order by time',
      ),
    ).toBe(
      [
        'SELECT',
        '  $__timeInterval(Timestamp) AS time,',
        '  ServiceName,',
        '  count() AS n',
        'FROM otel_traces',
        'WHERE $__timeFilter(Timestamp)',
        '  AND ServiceName IN (${service:sqlstring})',
        '  AND Duration BETWEEN 1 AND 2',
        'GROUP BY time, ServiceName',
        'ORDER BY time',
      ].join('\n'),
    );
  });

  it('writes what the builder writes as it is, and keeps the comments and the texts', () => {
    const written = buildQuery('time-series', {
      table: 'otel_traces',
      timeColumn: 'Timestamp',
      filters: [{ column: 'SpanName', operator: 'contains', value: 'select from where' }],
      groupBy: ['ServiceName'],
    });
    expect(formatSql(written)).toBe(written);
    expect(formatSql("-- top\nselect a from t -- why\nwhere b = 'and or' /* end */")).toBe(
      "-- top\nSELECT a\nFROM t -- why\nWHERE b = 'and or' /* end */",
    );
  });

  it('lays out subqueries, but not the arguments of the functions after them', () => {
    expect(formatSql('select a from (select a, b from t where x and y) where any(c) and f(d, e)')).toBe(
      [
        'SELECT a',
        'FROM (SELECT',
        '    a,',
        '    b',
        '  FROM t',
        '  WHERE x',
        '    AND y)',
        'WHERE any(c)',
        '  AND f(d, e)',
      ].join('\n'),
    );
    // A statement that can not be read is left as it is.
    expect(formatSql("select 'unclosed")).toBe("select 'unclosed");
  });
});
