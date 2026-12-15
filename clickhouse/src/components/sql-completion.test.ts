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

import type { CompletionResult } from '@codemirror/autocomplete';
import { CompletionContext } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';

import type { ColumnInfo, TableInfo, TableRef } from '../model/schema';
import type { SqlSchema } from './sql-completion';
import { completeSql } from './sql-completion';

function table(database: string, name: string, isInDefaultDatabase = true): TableInfo {
  return { database, name, engine: 'MergeTree', rows: 10, comment: '', sortingKey: '', isInDefaultDatabase };
}

function column(name: string, type: string): ColumnInfo {
  return { name, type, comment: '', isInSortingKey: false, isInPartitionKey: false };
}

const columnsRead: TableRef[] = [];
const SCHEMA: SqlSchema = {
  tables: async () => [table('otel', 'otel_traces'), table('archive', 'spans', false)],
  columns: async (ref) => {
    columnsRead.push(ref);
    return ref.name === 'otel_traces'
      ? [column('ServiceName', 'LowCardinality(String)'), column('k8s.pod', 'String')]
      : [];
  },
  mapKeys: async (_ref, mapColumn) =>
    mapColumn === 'SpanAttributes' ? [{ column: 'SpanAttributes', key: 'http.method' }] : [],
  variables: ['service'],
};

// Completes a statement at the position of `|`.
async function complete(text: string, explicit = false): Promise<CompletionResult | null> {
  const pos = text.indexOf('|');
  const doc = text.replace('|', '');
  return completeSql(new CompletionContext(EditorState.create({ doc }), pos, explicit), SCHEMA);
}

function labels(result: CompletionResult | null): string[] {
  return result?.options.map((option) => option.label) ?? [];
}

describe('completeSql', () => {
  beforeEach(() => {
    columnsRead.length = 0;
  });

  it('suggests the tables after FROM, the ones of the database of the datasource first', async () => {
    const result = await complete('SELECT * FROM otel_|');
    expect(labels(result)).toEqual(['otel_traces', 'archive.spans']);
    expect(result?.options.map((option) => option.boost)).toEqual([1, 0]);
    expect(result?.from).toBe('SELECT * FROM '.length);
  });

  it('suggests the columns of the tables of the statement, then the keywords and the functions', async () => {
    const result = await complete('SELECT Serv| FROM otel.otel_traces WHERE x = 1');
    expect(columnsRead).toEqual([{ database: 'otel', name: 'otel_traces' }]);
    expect(labels(result).slice(0, 2)).toEqual(['ServiceName', '`k8s.pod`']);
    expect(labels(result)).toContain('GROUP BY');
    expect(result?.options.find((option) => option.label === 'count')?.apply).toBe('count(');
    expect(result?.from).toBe('SELECT '.length);
  });

  it('suggests the keys of a map column', async () => {
    const result = await complete("SELECT count() FROM otel_traces WHERE SpanAttributes['http|");
    expect(labels(result)).toEqual(['http.method']);
    expect(result?.from).toBe("SELECT count() FROM otel_traces WHERE SpanAttributes['".length);
  });

  it('suggests the variables and the macros after $', async () => {
    const result = await complete('SELECT count() FROM otel_traces WHERE $|');
    expect(labels(result).slice(0, 2)).toEqual(['${service:sqlstring}', '$service']);
    expect(labels(result)).toContain('$__timeFilter');
    expect(result?.options.find((option) => option.label === '$__timeFilter')?.info).toMatch(/column >= <start>/);
  });

  it('suggests nothing inside a text, nor before anything is typed', async () => {
    expect(await complete("SELECT 'FROM |")).toBeNull();
    expect(await complete('SELECT |')).toBeNull();
    // Asking for the suggestions lists them anyway.
    expect(labels(await complete('SELECT |', true))).toContain('FROM');
  });
});
