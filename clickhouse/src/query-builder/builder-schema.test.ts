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

import type { ColumnInfo, TableInfo } from '../model/schema';
import {
  aggregationOptions,
  columnOptions,
  groupOptions,
  suggestionConditions,
  tableOptions,
  variableOptions,
} from './builder-schema';

function columns(...definitions: Array<[name: string, type: string]>): ColumnInfo[] {
  return definitions.map(([name, type]) => ({
    name,
    type,
    comment: '',
    isInSortingKey: false,
    isInPartitionKey: false,
  }));
}

function table(database: string, name: string, rows?: number): TableInfo {
  return {
    database,
    name,
    engine: rows === undefined ? 'View' : 'MergeTree',
    rows,
    comment: '',
    sortingKey: '',
    isInDefaultDatabase: database === 'otel',
  };
}

const COLUMNS = columns(
  ['ServiceName', 'LowCardinality(String)'],
  ['SeverityNumber', 'UInt8'],
  ['Timestamp', 'DateTime64(9)'],
  ['k8s.pod.name', 'String'],
  ['LogAttributes', 'Map(LowCardinality(String), String)'],
  ['Events.Name', 'Array(String)'],
);
const MAP_KEYS = [{ column: 'LogAttributes', key: "user's id" }];

describe('tableOptions', () => {
  it('lists the tables a query can name, the ones of the expected telemetry first in their database', () => {
    const options = tableOptions(
      [
        table('otel', 'otel_logs', 1200),
        table('otel', 'otel_traces', 3_400_000),
        table('otel', 'traces_view'),
        // The builder writes plain table names: this one would have to be quoted.
        table('otel', '.inner_id.abc', 1),
        table('archive', 'otel_traces', 10),
      ],
      'traces',
    );

    expect(options).toEqual([
      { value: 'otel_traces', group: 'otel', hint: '3.4M rows' },
      { value: 'traces_view', group: 'otel', hint: 'View' },
      { value: 'otel_logs', group: 'otel', hint: '1.2K rows' },
      { value: 'archive.otel_traces', group: 'archive', hint: '10 rows' },
    ]);
  });
});

describe('columnOptions', () => {
  it('lists the columns, then the keys of the map columns, as expressions', () => {
    expect(columnOptions(COLUMNS, MAP_KEYS).map(({ value, group }) => [group, value])).toEqual([
      ['Columns', 'ServiceName'],
      ['Columns', 'SeverityNumber'],
      ['Columns', 'Timestamp'],
      ['Columns', '`k8s.pod.name`'],
      ['Columns', 'LogAttributes'],
      ['Columns', '`Events.Name`'],
      ['LogAttributes', String.raw`LogAttributes['user\'s id']`],
    ]);
  });
});

describe('attributes', () => {
  it('lists the attributes of the rows before the ones of their resource and scope', () => {
    const spans = columns(
      ['ResourceAttributes', 'Map(LowCardinality(String), String)'],
      ['ScopeAttributes', 'Map(LowCardinality(String), String)'],
      ['SpanAttributes', 'Map(LowCardinality(String), String)'],
    );
    const keys = [
      { column: 'ResourceAttributes', key: 'host.name' },
      { column: 'ScopeAttributes', key: 'library' },
      { column: 'SpanAttributes', key: 'http.route' },
    ];
    const expected = ["SpanAttributes['http.route']", "ResourceAttributes['host.name']", "ScopeAttributes['library']"];
    expect(groupOptions(spans, keys).map(({ value }) => value)).toEqual(expected);
    expect(
      columnOptions(spans, keys)
        .slice(3)
        .map(({ value }) => value),
    ).toEqual(expected);
  });
});

describe('groupOptions', () => {
  it('lists the texts, the keys of the maps, then the other columns grouped as texts', () => {
    // Times, maps and arrays make no groups.
    expect(groupOptions(COLUMNS, MAP_KEYS).map(({ value, group }) => [group, value])).toEqual([
      ['Columns', 'ServiceName'],
      ['Columns', '`k8s.pod.name`'],
      ['LogAttributes', String.raw`LogAttributes['user\'s id']`],
      ['Other columns', 'toString(SeverityNumber)'],
    ]);
  });

  it('lists the texts with few values first', () => {
    const spans = columns(
      ['TraceId', 'String'],
      ['SpanName', 'LowCardinality(String)'],
      ['StatusMessage', 'String'],
      ['SpanKind', "Enum8('Server' = 1, 'Client' = 2)"],
    );
    expect(groupOptions(spans, []).map(({ value }) => value)).toEqual([
      'SpanName',
      'SpanKind',
      'TraceId',
      'StatusMessage',
    ]);
  });

  it('leaves the measures and the bookkeeping columns of the metric tables out', () => {
    const metrics = columns(
      ['MetricName', 'LowCardinality(String)'],
      ['TimeUnix', 'DateTime64(9)'],
      ['Value', 'Float64'],
      ['Flags', 'UInt32'],
      ['Attributes', 'Map(LowCardinality(String), String)'],
    );
    expect(groupOptions(metrics, [{ column: 'Attributes', key: 'state' }]).map(({ value }) => value)).toEqual([
      'MetricName',
      "Attributes['state']",
    ]);
  });
});

describe('suggestionConditions', () => {
  it('returns the conditions of the complete filters that do not read a variable', () => {
    expect(
      suggestionConditions([
        { column: 'ServiceName', operator: '=', value: 'cart' },
        { column: 'SpanName', operator: '=', value: '' },
        { column: 'ServiceName', operator: 'in', value: '$service' },
        { column: '', operator: '=', value: 'x' },
        { column: "SpanAttributes['http.status_code']", operator: '>=', value: '500' },
      ]),
    ).toEqual(["ServiceName = 'cart'", "SpanAttributes['http.status_code'] >= '500'"]);
  });
});

describe('variableOptions', () => {
  it('suggests the variables of the dashboard', () => {
    expect(variableOptions(['service', 'env'])).toEqual([
      { value: '$service', group: 'Variables', hint: 'selected values' },
      { value: '$env', group: 'Variables', hint: 'selected values' },
    ]);
  });
});

describe('aggregationOptions', () => {
  const traceColumns = columns(
    ['ServiceName', 'LowCardinality(String)'],
    ['Duration', 'UInt64'],
    ['SpanAttributes', 'Map(LowCardinality(String), String)'],
    ['Scores', 'Map(String, Float64)'],
  );
  const keys = [
    { column: 'SpanAttributes', key: 'http.method', isNumeric: false },
    { column: 'SpanAttributes', key: 'http.status_code', isNumeric: true },
    { column: 'Scores', key: 'cpu' },
  ];

  it('suggests numbers to the functions reading numbers', () => {
    // Texts are only suggested when they hold numbers.
    expect(aggregationOptions('avg', traceColumns, keys).map((option) => option.value)).toEqual([
      'Duration',
      'Duration / 1e6',
      "toFloat64OrNull(SpanAttributes['http.status_code'])",
      "Scores['cpu']",
    ]);
  });

  it('leaves the bookkeeping columns of the OpenTelemetry tables out', () => {
    const metrics = columns(
      ['MetricName', 'LowCardinality(String)'],
      ['TimeUnix', 'DateTime64(9)'],
      ['Value', 'Float64'],
      ['Flags', 'UInt32'],
      ['IsMonotonic', 'Bool'],
    );
    expect(aggregationOptions('sum', metrics, []).map((option) => option.value)).toEqual(['Value']);
  });

  it('suggests every column to the functions counting values', () => {
    expect(aggregationOptions('count_distinct', traceColumns, keys)).toEqual(columnOptions(traceColumns, keys));
  });
});
