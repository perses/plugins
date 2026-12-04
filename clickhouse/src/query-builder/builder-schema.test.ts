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
import { columnOptions, groupOptions, tableOptions } from './builder-schema';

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

describe('groupOptions', () => {
  it('groups the columns that are not texts as texts, and leaves the maps and the arrays out', () => {
    expect(groupOptions(COLUMNS, MAP_KEYS).map(({ value }) => value)).toEqual([
      'ServiceName',
      'toString(SeverityNumber)',
      'toString(Timestamp)',
      '`k8s.pod.name`',
      String.raw`LogAttributes['user\'s id']`,
    ]);
  });
});
