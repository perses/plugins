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

import { buildExemplarQuery, buildLogVolumeQuery, buildQuery, filterCondition, withQuery } from './build-query';
import type { ClickHouseQueryBuilderSpec } from './query-builder-types';

describe('buildQuery', () => {
  it('writes nothing until a table is selected', () => {
    expect(buildQuery('time-series', { table: '' })).toBe('');
    // A table name can not carry SQL.
    expect(buildQuery('logs', { table: 'otel_logs; DROP TABLE otel_logs' })).toBe('');
  });

  it('counts the rows of each interval by default', () => {
    expect(buildQuery('time-series', { table: 'otel_traces', timeColumn: 'Timestamp' })).toBe(
      [
        'SELECT',
        '  $__timeInterval(Timestamp) AS time,',
        '  count() AS count',
        'FROM otel_traces',
        'WHERE $__timeFilter(Timestamp)',
        'GROUP BY time',
        'ORDER BY time',
      ].join('\n'),
    );
  });

  it('writes the values, the groups and the filters of a time series query', () => {
    const builder: ClickHouseQueryBuilderSpec = {
      table: 'otel.otel_traces',
      timeColumn: 'Timestamp',
      aggregations: [
        { function: 'rate' },
        { function: 'p95', column: 'Duration / 1e6', alias: 'p95_ms' },
        { function: 'avg', column: 'Duration' },
        { function: 'count_distinct', column: "SpanAttributes['user.id']" },
        // Not complete yet: it is left out.
        { function: 'sum' },
      ],
      groupBy: ['ServiceName', "SpanAttributes['http.method']", ' '],
      filters: [
        { column: 'SpanKind', operator: '=', value: 'Server' },
        { column: 'ServiceName', operator: '=', value: '$service' },
        { column: 'StatusCode', operator: '!=', value: '' },
      ],
    };

    expect(buildQuery('time-series', builder)).toBe(
      [
        'SELECT',
        '  $__timeInterval(Timestamp) AS time,',
        '  ServiceName,',
        "  SpanAttributes['http.method'] AS `http.method`,",
        '  count() / $__interval_s AS rate,',
        '  quantile(0.95)(Duration / 1e6) AS p95_ms,',
        '  avg(Duration) AS avg_Duration,',
        "  uniq(SpanAttributes['user.id']) AS count_distinct_user_id",
        'FROM otel.otel_traces',
        'WHERE $__timeFilter(Timestamp)',
        "  AND SpanKind = 'Server'",
        // All the services are read when all of them are selected.
        '  AND $__conditionalAll(ServiceName IN (${service:sqlstring}), $service)',
        'GROUP BY time, ServiceName, `http.method`',
        'ORDER BY time',
      ].join('\n'),
    );
  });

  it('groups by a column read as a text, named after the column', () => {
    // A time series query reads a numeric column as a value: a number is grouped as a text.
    const query = buildQuery('time-series', {
      table: 'otel_logs',
      timeColumn: 'Timestamp',
      groupBy: ['toString(SeverityNumber)', 'toString(`http.status`)'],
    });

    expect(query).toContain(
      '  toString(SeverityNumber) AS SeverityNumber,\n  toString(`http.status`) AS `http.status`,',
    );
    expect(query).toContain('GROUP BY time, SeverityNumber, `http.status`');
  });

  it('does not name a group like a column that a filter or a value reads', () => {
    // ClickHouse would read the name as the group in the filter and in the value.
    const query = buildQuery('time-series', {
      table: 'otel_logs',
      timeColumn: 'Timestamp',
      aggregations: [{ function: 'max', column: 'Duration' }],
      groupBy: ['toString(SeverityNumber)', 'toString(Duration)', "LogAttributes['SeverityNumber']"],
      filters: [{ column: 'SeverityNumber', operator: '>=', value: '17' }],
    });

    expect(query).toBe(
      [
        'SELECT',
        '  $__timeInterval(Timestamp) AS time,',
        '  toString(SeverityNumber),',
        '  toString(Duration),',
        "  LogAttributes['SeverityNumber'] AS `LogAttributes.SeverityNumber`,",
        '  max(Duration) AS max_Duration',
        'FROM otel_logs',
        'WHERE $__timeFilter(Timestamp)',
        "  AND SeverityNumber >= '17'",
        'GROUP BY time, toString(SeverityNumber), toString(Duration), `LogAttributes.SeverityNumber`',
        'ORDER BY time',
      ].join('\n'),
    );
  });

  it('gives a name of its own to each group', () => {
    const query = buildQuery('time-series', {
      table: 'otel_traces',
      timeColumn: 'Timestamp',
      groupBy: [
        "SpanAttributes['host.name']",
        "ResourceAttributes['host.name']",
        // The same group twice.
        "SpanAttributes['host.name']",
        "SpanAttributes['time']",
        "SpanAttributes['count']",
      ],
    });

    expect(query).toBe(
      [
        'SELECT',
        '  $__timeInterval(Timestamp) AS time,',
        "  SpanAttributes['host.name'] AS `host.name`,",
        "  ResourceAttributes['host.name'] AS `ResourceAttributes.host.name`,",
        "  SpanAttributes['time'] AS `SpanAttributes.time`,",
        "  SpanAttributes['count'] AS count,",
        '  count() AS count_2',
        'FROM otel_traces',
        'WHERE $__timeFilter(Timestamp)',
        'GROUP BY time, `host.name`, `ResourceAttributes.host.name`, `SpanAttributes.time`, count',
        'ORDER BY time',
      ].join('\n'),
    );
  });

  it('names the intervals differently when the query reads a "time" column', () => {
    // The filter on the time range would read the intervals instead of the column.
    expect(buildQuery('time-series', { table: 'events', timeColumn: 'time' })).toBe(
      [
        'SELECT',
        '  $__timeInterval(time) AS time_bucket,',
        '  count() AS count',
        'FROM events',
        'WHERE $__timeFilter(time)',
        'GROUP BY time_bucket',
        'ORDER BY time_bucket',
      ].join('\n'),
    );
    expect(
      buildQuery('time-series', {
        table: 'events',
        timeColumn: 'created_at',
        filters: [{ column: 'toHour(time)', operator: '=', value: '9' }],
      }),
    ).toContain('$__timeInterval(created_at) AS time_bucket,');
    // A text of a filter is not a column.
    expect(
      buildQuery('time-series', {
        table: 'events',
        timeColumn: 'created_at',
        filters: [{ column: "attributes['time']", operator: '=', value: 'time' }],
      }),
    ).toContain('$__timeInterval(created_at) AS time,');
  });

  it('gives a name of its own to each value', () => {
    const query = buildQuery('time-series', {
      table: 't',
      timeColumn: 'ts',
      aggregations: [{ function: 'count' }, { function: 'count' }, { function: 'max', column: 'a + b' }],
    });

    expect(query).toContain('count() AS count,\n  count() AS count_2,\n  max(a + b) AS max\n');
  });

  it('writes a table: a row per group over the whole time range, the highest values first', () => {
    const builder: ClickHouseQueryBuilderSpec = {
      table: 'otel_traces',
      timeColumn: 'Timestamp',
      format: 'table',
      aggregations: [{ function: 'count', alias: 'spans' }, { function: 'rate' }],
      groupBy: ['ServiceName'],
      limit: 10,
    };

    expect(buildQuery('time-series', builder)).toBe(
      [
        'SELECT',
        '  ServiceName,',
        '  count() AS spans,',
        '  count() / greatest(toUnixTimestamp($__toTime) - toUnixTimestamp($__fromTime), 1) AS rate',
        'FROM otel_traces',
        'WHERE $__timeFilter(Timestamp)',
        'GROUP BY ServiceName',
        'ORDER BY spans DESC',
        'LIMIT 10',
      ].join('\n'),
    );
  });

  it('writes a table when the rows have no time', () => {
    expect(
      buildQuery('time-series', { table: 'cities', aggregations: [{ function: 'sum', column: 'population' }] }),
    ).toBe(['SELECT', '  sum(population) AS sum_population', 'FROM cities', 'ORDER BY sum_population DESC'].join('\n'));
  });

  it('reads the most recent logs', () => {
    expect(
      buildQuery('logs', {
        table: 'otel_logs',
        timeColumn: 'Timestamp',
        columns: ['Body', 'SeverityText', "LogAttributes['code.function']"],
        filters: [{ column: 'Body', operator: 'contains', value: '50%_off' }],
        limit: 200,
      }),
    ).toBe(
      [
        "SELECT Timestamp, Body, SeverityText, LogAttributes['code.function']",
        'FROM otel_logs',
        'WHERE $__timeFilter(Timestamp)',
        String.raw`  AND Body ILIKE '%50\\%\\_off%'`,
        'ORDER BY Timestamp DESC',
        'LIMIT 200',
      ].join('\n'),
    );
  });

  it('reads every column of a table as logs, naming its time column as a log query expects it', () => {
    expect(buildQuery('logs', { table: 'otel_logs', timeColumn: 'Timestamp' })).toBe(
      ['SELECT *', 'FROM otel_logs', 'WHERE $__timeFilter(Timestamp)', 'ORDER BY Timestamp DESC', 'LIMIT 1000'].join(
        '\n',
      ),
    );
    expect(buildQuery('logs', { table: 'events', timeColumn: 'event_time' })).toContain(
      'SELECT event_time AS timestamp, *\n',
    );
    expect(buildQuery('logs', { table: 'events', timeColumn: 'event_time', columns: ['message'] })).toContain(
      'SELECT event_time AS timestamp, message\n',
    );
    // Without a time column, the rows are neither filtered nor sorted.
    expect(buildQuery('logs', { table: 'events' })).toBe('SELECT *\nFROM events\nLIMIT 1000');
  });

  it('searches for the spans of traces', () => {
    expect(
      buildQuery('traces', {
        table: 'otel_traces',
        timeColumn: 'Timestamp',
        filters: [
          { column: 'ServiceName', operator: 'in', value: 'checkout, cart ,' },
          { column: 'Duration / 1e6', operator: '>', value: '500' },
        ],
      }),
    ).toBe(
      [
        'SELECT TraceId, Timestamp',
        'FROM otel_traces',
        'WHERE $__timeFilter(Timestamp)',
        "  AND ServiceName IN ('checkout', 'cart')",
        "  AND Duration / 1e6 > '500'",
      ].join('\n'),
    );
    // A trace search returns the time of the spans as "Timestamp".
    expect(buildQuery('traces', { table: 'spans', timeColumn: 'start_time' })).toBe(
      'SELECT TraceId, start_time AS Timestamp\nFROM spans\nWHERE $__timeFilter(start_time)',
    );
    expect(buildQuery('traces', { table: 'otel_traces' })).toContain('WHERE $__timeFilter(Timestamp)');
  });

  it('reads the samples of the OpenTelemetry profiles', () => {
    expect(
      buildQuery('profiles', {
        table: 'otel_profiles',
        timeColumn: 'Timestamp',
        filters: [{ column: 'SampleType', operator: '=', value: 'samples' }],
      }),
    ).toBe(
      [
        'SELECT',
        '  Timestamp AS time,',
        "  arrayMap((name, file) -> if(name != '', name, file), FunctionNames, MappingFileNames) AS stack,",
        '  length(TimestampsUnixNano) AS value,',
        '  SampleType AS name,',
        '  SampleUnit AS unit',
        'FROM otel_profiles',
        'WHERE $__timeFilter(Timestamp)',
        "  AND SampleType = 'samples'",
      ].join('\n'),
    );
  });
});

describe('filterCondition', () => {
  it('writes the values as string literals, which can not carry SQL', () => {
    expect(filterCondition({ column: 'Body', operator: '=', value: "it's \\ here" })).toBe(
      String.raw`Body = 'it\'s \\ here'`,
    );
    expect(filterCondition({ column: 'Duration', operator: '>=', value: '1000' })).toBe("Duration >= '1000'");
  });

  it('matches every selected value of a variable', () => {
    expect(filterCondition({ column: 'ServiceName', operator: '!=', value: '${service}' })).toBe(
      'ServiceName NOT IN (${service:sqlstring})',
    );
    expect(filterCondition({ column: 'ServiceName', operator: 'in', value: '$service, frontend' })).toBe(
      "ServiceName IN (${service:sqlstring}, 'frontend')",
    );
    expect(filterCondition({ column: 'Body', operator: 'not contains', value: '$text' })).toBe(
      "Body NOT ILIKE concat('%', ${text:sqlstring}, '%')",
    );
    expect(filterCondition({ column: 'SpanName', operator: 'matches', value: '$pattern' })).toBe(
      'match(SpanName, ${pattern:sqlstring})',
    );
    // A macro is not a variable, nor is an amount.
    expect(filterCondition({ column: 'a', operator: '=', value: '$__interval_s' })).toBe("a = '$__interval_s'");
    expect(filterCondition({ column: 'price', operator: '=', value: '$100' })).toBe("price = '$100'");
  });

  it('never writes a variable inside a string literal, where its value could end the literal', () => {
    expect(filterCondition({ column: 'Host', operator: '=', value: 'api-$env.example.com' })).toBe(
      "Host = concat('api-', ${env:sqlstring}, '.example.com')",
    );
    expect(filterCondition({ column: 'Body', operator: 'contains', value: '100% of ${user:raw}' })).toBe(
      "Body ILIKE concat('%', '100\\\\% of ', ${user:sqlstring}, '%')",
    );
    expect(filterCondition({ column: 'Host', operator: 'in', value: 'a-$env, b' })).toBe(
      "Host IN (concat('a-', ${env:sqlstring}), 'b')",
    );
  });

  it('writes regular expressions and lists', () => {
    expect(filterCondition({ column: 'SpanName', operator: 'matches', value: '^GET /api/.*' })).toBe(
      "match(SpanName, '^GET /api/.*')",
    );
    expect(filterCondition({ column: 'StatusCode', operator: 'not in', value: 'Ok,Unset' })).toBe(
      "StatusCode NOT IN ('Ok', 'Unset')",
    );
  });

  it('ignores the filters that are not complete', () => {
    expect(filterCondition({ column: ' ', operator: '=', value: 'a' })).toBeUndefined();
    expect(filterCondition({ column: 'a', operator: '=', value: ' ' })).toBeUndefined();
    expect(filterCondition({ column: 'a', operator: 'in', value: ' , ' })).toBeUndefined();
  });
});

describe('buildLogVolumeQuery', () => {
  it('counts the logs of the builder over time, by level when the logs have one', () => {
    expect(
      buildLogVolumeQuery({
        table: 'otel_logs',
        timeColumn: 'Timestamp',
        columns: ['Timestamp', 'Body', 'SeverityText'],
        filters: [{ column: 'SeverityText', operator: '=', value: 'ERROR' }],
        limit: 10,
      }),
    ).toBe(
      [
        'SELECT',
        '  $__timeInterval(__time) AS time,',
        "  if(__level = '', 'unknown', __level) AS level,",
        '  count() AS logs',
        'FROM (',
        "SELECT Timestamp AS __time, lower(ifNull(toString(SeverityText), '')) AS __level",
        'FROM otel_logs',
        'WHERE $__timeFilter(Timestamp)',
        "  AND SeverityText = 'ERROR'",
        ')',
        'GROUP BY time, level',
        'ORDER BY time',
      ].join('\n'),
    );
  });

  it('counts the rows of any table, whatever its columns', () => {
    expect(buildLogVolumeQuery({ table: 'app.events', timeColumn: 'event_time' })).toBe(
      [
        'SELECT',
        '  $__timeInterval(__time) AS time,',
        '  count() AS logs',
        'FROM (',
        'SELECT event_time AS __time',
        'FROM app.events',
        'WHERE $__timeFilter(event_time)',
        ')',
        'GROUP BY time',
        'ORDER BY time',
      ].join('\n'),
    );
  });

  it('has no volume without a time column or a table', () => {
    expect(buildLogVolumeQuery({ table: 'events' })).toBeUndefined();
    expect(buildLogVolumeQuery({ table: '', timeColumn: 'Timestamp' })).toBeUndefined();
  });
});

describe('withQuery', () => {
  it('keeps the builder with the query it wrote, and drops it from a query written by hand', () => {
    const spec = { query: 'SELECT 1', minStep: '1m', builder: { table: 'a' } };

    expect(withQuery(spec, 'SELECT 2', { table: 'b' })).toEqual({
      query: 'SELECT 2',
      minStep: '1m',
      builder: { table: 'b' },
    });
    expect(withQuery(spec, 'SELECT 3', undefined)).toStrictEqual({ query: 'SELECT 3', minStep: '1m' });
  });
});

describe('buildExemplarQuery', () => {
  it('reads the rows with the highest value of each interval, named like the series', () => {
    expect(
      buildExemplarQuery({
        table: 'otel_traces',
        timeColumn: 'Timestamp',
        aggregations: [{ function: 'rate' }, { function: 'p95', column: 'Duration / 1e6', alias: 'p95_ms' }],
        groupBy: ['ServiceName', "SpanAttributes['http.route']"],
        filters: [{ column: 'SpanKind', operator: '=', value: 'Server' }],
      }),
    ).toBe(
      [
        'SELECT',
        '  Timestamp AS time,',
        '  ServiceName,',
        "  SpanAttributes['http.route'] AS `http.route`,",
        '  Duration / 1e6 AS value,',
        "  'p95_ms' AS __name__,",
        '  TraceId AS trace_id,',
        '  SpanId AS span_id',
        'FROM otel_traces',
        'WHERE $__timeFilter(Timestamp)',
        "  AND SpanKind = 'Server'",
        'ORDER BY value DESC',
        'LIMIT 2 BY $__timeInterval(Timestamp)',
        'LIMIT 300',
      ].join('\n'),
    );
  });

  it('writes none without a value computed from a column, or for a table', () => {
    const builder = { table: 'otel_traces', timeColumn: 'Timestamp' };
    expect(buildExemplarQuery({ ...builder, aggregations: [{ function: 'count' }] })).toBeUndefined();
    expect(
      buildExemplarQuery({ ...builder, aggregations: [{ function: 'count_distinct', column: 'TraceId' }] }),
    ).toBeUndefined();
    expect(
      buildExemplarQuery({ ...builder, format: 'table', aggregations: [{ function: 'max', column: 'Duration' }] }),
    ).toBeUndefined();
    expect(
      buildExemplarQuery({ table: 'otel_traces', aggregations: [{ function: 'max', column: 'Duration' }] }),
    ).toBeUndefined();
  });
});
