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
import { DEFAULT_TELEMETRY, resolveTelemetry } from '../../model/telemetry';
import {
  bodyExpression,
  contextQuery,
  fieldExpression,
  logSource,
  readEventEntry,
  SHOW_CONTEXT_EVENT,
  traceIdOf,
  traceLogsQuery,
  traceQuery,
  withLogFilter,
} from './log-actions';

function columns(...definitions: Array<[name: string, type: string]>): ColumnInfo[] {
  return definitions.map(([name, type]) => ({
    name,
    type,
    comment: '',
    isInSortingKey: false,
    isInPartitionKey: false,
  }));
}

const LOG_COLUMNS = columns(
  ['Timestamp', 'DateTime64(9)'],
  ['Body', 'String'],
  ['SeverityText', 'LowCardinality(String)'],
  ['ServiceName', 'LowCardinality(String)'],
  ['LogAttributes', 'Map(LowCardinality(String), String)'],
);

describe('fieldExpression', () => {
  it('finds the column, the key of a map or the level a label was read from', () => {
    expect(fieldExpression('ServiceName', LOG_COLUMNS)).toBe('ServiceName');
    expect(fieldExpression('LogAttributes.user.id', LOG_COLUMNS)).toBe("LogAttributes['user.id']");
    expect(fieldExpression('level', LOG_COLUMNS)).toBe('SeverityText');
    expect(fieldExpression('unknown', LOG_COLUMNS)).toBeUndefined();
  });

  it('finds the column holding the lines of the logs', () => {
    expect(bodyExpression(LOG_COLUMNS, DEFAULT_TELEMETRY)).toBe('Body');
    expect(bodyExpression(columns(['msg', 'String']), DEFAULT_TELEMETRY)).toBe('msg');
    expect(bodyExpression(columns(['other', 'String']), DEFAULT_TELEMETRY)).toBeUndefined();
  });
});

describe('withLogFilter', () => {
  it('adds a filter to a query of the builder, or to SQL the builder reads', () => {
    const filter = { column: 'ServiceName', operator: '=' as const, value: 'cart' };
    const fromBuilder = withLogFilter({ query: 'x', builder: { table: 'otel_logs', timeColumn: 'Timestamp' } }, filter);
    expect(fromBuilder?.query).toContain("AND ServiceName = 'cart'");
    expect(fromBuilder?.builder?.filters).toEqual([filter]);

    const fromSql = withLogFilter(
      { query: 'SELECT * FROM otel_logs WHERE $__timeFilter(Timestamp) ORDER BY Timestamp DESC LIMIT 100' },
      filter,
    );
    expect(fromSql?.builder).toMatchObject({ table: 'otel_logs', limit: 100, filters: [filter] });

    expect(withLogFilter({ query: 'SELECT * FROM a JOIN b ON a.x = b.x' }, filter)).toBeUndefined();
  });
});

describe('contextQuery', () => {
  it('reads the logs of the same service written around a log', () => {
    const entry = { timestamp: 1_800_000_000.5, line: 'boom', labels: { ServiceName: "o'clock" } };
    expect(contextQuery(entry, logSource({ query: '' }, DEFAULT_TELEMETRY), DEFAULT_TELEMETRY)).toBe(
      [
        'SELECT * FROM otel_logs',
        'WHERE Timestamp >= fromUnixTimestamp64Milli(1799999970500)',
        '  AND Timestamp <= fromUnixTimestamp64Milli(1800000030500)',
        String.raw`  AND ServiceName = 'o\'clock'`,
        'ORDER BY Timestamp',
        'LIMIT 500',
      ].join('\n'),
    );
    // The logs of a builder query are read from its table.
    expect(logSource({ query: 'x', builder: { table: 'app.logs', timeColumn: 'ts' } }, DEFAULT_TELEMETRY)).toEqual({
      table: 'app.logs',
      timeColumn: 'ts',
    });
  });
});

describe('traces of the logs', () => {
  const telemetry = resolveTelemetry({ logs: { traceIdColumn: 'trace' }, traces: { table: 'app.spans' } });

  it('finds the trace of a log, in the column of the datasource or a usual one', () => {
    expect(traceIdOf({ timestamp: 0, line: '', labels: { trace: 'abc' } }, telemetry)).toBe('abc');
    expect(traceIdOf({ timestamp: 0, line: '', labels: { TraceId: 'def' } }, telemetry)).toBe('def');
    expect(traceIdOf({ timestamp: 0, line: '', labels: { trace: '' } }, telemetry)).toBeUndefined();
  });

  it('displays a trace, and lists the logs of a trace, from the tables of the datasource', () => {
    expect(traceQuery('abc', telemetry, undefined).spec.plugin.spec).toEqual({ table: 'app.spans', query: 'abc' });
    const logs = traceLogsQuery('abc', telemetry, { kind: 'ClickHouseDatasource', name: 'ch' });
    expect(logs.spec.plugin.spec).toMatchObject({
      datasource: { kind: 'ClickHouseDatasource', name: 'ch' },
      query: expect.stringContaining("AND trace = 'abc'"),
    });
  });
});

describe('readEventEntry', () => {
  it('reads the log an action of the logs table was run on', () => {
    const entry = { timestamp: 1, line: 'a', labels: { x: 'y' } };
    const event = new CustomEvent(SHOW_CONTEXT_EVENT, { detail: JSON.stringify({ id: 3, data: entry }) });
    expect(readEventEntry(event)).toEqual(entry);
    expect(readEventEntry(new CustomEvent(SHOW_CONTEXT_EVENT, { detail: 'not json' }))).toBeUndefined();
  });
});
