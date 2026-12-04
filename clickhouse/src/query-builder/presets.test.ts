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

import type { ColumnInfo } from '../model/schema';
import { createBuilder } from './presets';

function columns(...definitions: Array<[name: string, type: string]>): ColumnInfo[] {
  return definitions.map(([name, type]) => ({
    name,
    type,
    comment: '',
    isInSortingKey: false,
    isInPartitionKey: false,
  }));
}

const TRACES = columns(
  ['Timestamp', 'DateTime64(9)'],
  ['TraceId', 'String'],
  ['SpanId', 'String'],
  ['SpanName', 'LowCardinality(String)'],
  ['ServiceName', 'LowCardinality(String)'],
  ['Duration', 'UInt64'],
);
const LOGS = columns(
  ['Timestamp', 'DateTime64(9)'],
  ['TraceId', 'String'],
  ['SeverityText', 'LowCardinality(String)'],
  ['SeverityNumber', 'UInt8'],
  ['ServiceName', 'LowCardinality(String)'],
  ['Body', 'String'],
  ['LogAttributes', 'Map(LowCardinality(String), String)'],
  ['EventName', 'String'],
);
const METRICS = columns(
  ['ServiceName', 'LowCardinality(String)'],
  ['MetricName', 'LowCardinality(String)'],
  ['Attributes', 'Map(LowCardinality(String), String)'],
  ['StartTimeUnix', 'DateTime'],
  ['TimeUnix', 'DateTime'],
  ['Value', 'Float64'],
);
const PROFILES = columns(
  ['Timestamp', 'DateTime64(9)'],
  ['SampleType', 'LowCardinality(String)'],
  ['ServiceName', 'LowCardinality(String)'],
  ['FunctionNames', 'Array(LowCardinality(String))'],
);

describe('createBuilder', () => {
  it('graphs the spans of each service of a traces table', () => {
    expect(createBuilder('time-series', 'otel_traces', TRACES)).toEqual({
      table: 'otel_traces',
      timeColumn: 'Timestamp',
      aggregations: [{ function: 'count' }],
      groupBy: ['ServiceName'],
    });
  });

  it('graphs a metric, once it is chosen', () => {
    expect(createBuilder('time-series', 'otel_metrics_gauge', METRICS, { format: 'table', limit: 5 })).toEqual({
      table: 'otel_metrics_gauge',
      timeColumn: 'TimeUnix',
      format: 'table',
      limit: 5,
      filters: [{ column: 'MetricName', operator: '=', value: '' }],
      aggregations: [{ function: 'avg', column: 'Value' }],
      groupBy: ['ServiceName'],
    });
  });

  it('reads the usual columns of a logs table, and every column of another one', () => {
    expect(createBuilder('logs', 'otel_logs', LOGS)).toEqual({
      table: 'otel_logs',
      timeColumn: 'Timestamp',
      columns: ['Timestamp', 'Body', 'SeverityText', 'ServiceName', 'TraceId', 'LogAttributes'],
      filters: [{ column: 'ServiceName', operator: '=', value: '' }],
    });
    expect(createBuilder('logs', 'otel_traces', TRACES)).toEqual({ table: 'otel_traces', timeColumn: 'Timestamp' });
  });

  it('shows the columns traces and profiles are filtered by', () => {
    expect(createBuilder('traces', 'otel_traces', TRACES).filters).toEqual([
      { column: 'ServiceName', operator: '=', value: '' },
    ]);
    expect(createBuilder('profiles', 'otel_profiles', PROFILES).filters).toEqual([
      { column: 'ServiceName', operator: '=', value: '' },
      { column: 'SampleType', operator: '=', value: '' },
    ]);
  });

  it('starts from the table alone when its columns are not known', () => {
    expect(createBuilder('time-series', 'events', [])).toEqual({
      table: 'events',
      aggregations: [{ function: 'count' }],
    });
    expect(createBuilder('traces', 'spans', [])).toEqual({ table: 'spans' });
  });

  it('quotes a time column whose name is not a plain identifier', () => {
    expect(createBuilder('logs', 'events', columns(['event.time', 'DateTime'])).timeColumn).toBe('`event.time`');
  });
});
