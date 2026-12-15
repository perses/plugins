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

import type { Completion, CompletionContext, CompletionResult, CompletionSource } from '@codemirror/autocomplete';
import { useEvent, VariableContext } from '@perses-dev/plugin-system';
import { useQueryClient } from '@tanstack/react-query';
import { useContext } from 'react';

import type { ClickHouseDatasourceSelectValue } from '../model/click-house-selectors';
import { MACRO_NAMES } from '../model/macros';
import type { ColumnInfo, MapKey, TableInfo, TableRef } from '../model/schema';
import { columnExpression, parseTableName, tableQueryName } from '../model/schema';
import { columnsQueryOptions, mapKeysQueryOptions, tablesQueryOptions, useSchemaSource } from '../model/use-schema';
import { formatRowCount } from '../query-builder/builder-schema';
import { MACROS } from './query-help';

/** What the completion of a statement reads from the datasource. */
export interface SqlSchema {
  tables: () => Promise<TableInfo[]>;
  columns: (table: TableRef) => Promise<ColumnInfo[]>;
  mapKeys: (table: TableRef, column: string) => Promise<MapKey[]>;
  /** Names of the variables of the dashboard. */
  variables: string[];
}

const KEYWORDS = [
  'SELECT',
  'FROM',
  'WHERE',
  'AND',
  'OR',
  'NOT',
  'IN',
  'AS',
  'GROUP BY',
  'ORDER BY',
  'LIMIT',
  'DESC',
  'ASC',
  'HAVING',
  'DISTINCT',
  'JOIN',
  'LEFT JOIN',
  'ON',
  'ILIKE',
  'LIKE',
  'BETWEEN',
  'IS NULL',
  'IS NOT NULL',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'WITH',
  'UNION ALL',
];
const FUNCTIONS = [
  'count',
  'countIf',
  'uniq',
  'sum',
  'sumIf',
  'avg',
  'avgIf',
  'min',
  'max',
  'any',
  'argMax',
  'argMin',
  'quantile',
  'quantiles',
  'toString',
  'toFloat64OrNull',
  'toStartOfInterval',
  'toDateTime',
  'toUnixTimestamp',
  'now',
  'if',
  'multiIf',
  'lower',
  'upper',
  'concat',
  'round',
  'length',
  'arrayJoin',
  'mapKeys',
  'mapValues',
  'match',
  'position',
];
const STATIC_OPTIONS: Completion[] = [
  ...KEYWORDS.map((label): Completion => ({ label, type: 'keyword' })),
  ...FUNCTIONS.map((label): Completion => ({ label, type: 'function', apply: `${label}(` })),
];

// The descriptions of the macros, from the help of the queries.
function macroDescription(name: string): string | undefined {
  return MACROS.find(({ macro }) => macro.startsWith(`$${name}(`) || macro.split(', ').includes(`$${name}`))
    ?.description;
}

const MACRO_OPTIONS: Completion[] = MACRO_NAMES.map((name) => ({
  label: `$${name}`,
  type: 'constant',
  info: macroDescription(name),
}));

// The key of a map column being typed, e.g. `SpanAttributes['http.me`.
const MAP_KEY_BEFORE = /(`[^`]+`|[A-Za-z_]\w*)\s*\[\s*'((?:[^'\\]|\\.)*)$/;
const VARIABLE_BEFORE = /\$\{?[\w:]*$/;
const TABLE_BEFORE = /\b(?:FROM|JOIN)\s+([\w.]*)$/i;
const TABLE_REFERENCE = /\b(?:FROM|JOIN)\s+([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)/gi;
const STRING_LITERAL = /'(?:[^'\\]|\\.)*'/g;

// The tables a statement reads, as named after FROM and JOIN.
function referencedTables(statement: string): TableRef[] {
  const tables: TableRef[] = [];
  for (const match of statement.replace(STRING_LITERAL, "''").matchAll(TABLE_REFERENCE)) {
    const ref = parseTableName(match[1]);
    if (ref && !tables.some((table) => table.name === ref.name && table.database === ref.database)) tables.push(ref);
  }
  return tables;
}

// Reports whether the position is inside a string literal: an odd number of quotes before it.
function isInText(before: string): boolean {
  return (before.replace(/\\./g, '').match(/'/g)?.length ?? 0) % 2 === 1;
}

async function settle<Value>(promise: Promise<Value>, fallback: Value): Promise<Value> {
  try {
    return await promise;
  } catch {
    return fallback;
  }
}

/**
 * completeSql suggests what can be typed at the cursor of a statement: the tables after FROM and JOIN, the keys of a
 * map column after `column['`, the macros and the variables after `$`, and otherwise the columns of the tables the
 * statement reads, the keywords and the usual functions.
 */
export async function completeSql(context: CompletionContext, schema: SqlSchema): Promise<CompletionResult | null> {
  const { state, pos } = context;
  const statement = state.doc.toString();
  const before = state.sliceDoc(0, pos);

  const mapKey = MAP_KEY_BEFORE.exec(before);
  if (mapKey) {
    const column = (mapKey[1] ?? '').replace(/^`|`$/g, '');
    const typed = mapKey[2] ?? '';
    const lists = await Promise.all(
      referencedTables(statement).map((table) => settle(schema.mapKeys(table, column), [])),
    );
    const keys = [...new Set(lists.flat().map((entry) => entry.key))];
    return {
      from: pos - typed.length,
      options: keys.map((key) => ({ label: key, type: 'property', detail: column })),
      validFor: /^[^'\\]*$/,
    };
  }
  if (isInText(before)) return null;

  const variable = VARIABLE_BEFORE.exec(before);
  if (variable) {
    const variables = schema.variables.flatMap((name): Completion[] => [
      { label: `\${${name}:sqlstring}`, type: 'variable', detail: 'quoted values' },
      { label: `$${name}`, type: 'variable', detail: 'values' },
    ]);
    return { from: pos - variable[0].length, options: [...variables, ...MACRO_OPTIONS], validFor: /^\$\{?[\w:]*$/ };
  }

  const table = TABLE_BEFORE.exec(before);
  if (table) {
    const tables = await settle(schema.tables(), []);
    return {
      from: pos - (table[1] ?? '').length,
      options: tables.map((info) => ({
        label: tableQueryName(info),
        type: 'class',
        detail: info.rows === undefined ? info.engine : `${formatRowCount(info.rows)} rows`,
        // The tables of the database of the datasource first.
        boost: info.isInDefaultDatabase ? 1 : 0,
      })),
      validFor: /^[\w.]*$/,
    };
  }

  const word = context.matchBefore(/\w+/);
  if (!word && !context.explicit) return null;
  const lists = await Promise.all(referencedTables(statement).map((ref) => settle(schema.columns(ref), [])));
  const columns = lists.flat().map((column): Completion => ({
    label: columnExpression(column.name),
    type: 'property',
    detail: column.type,
    // The columns of the tables of the statement first.
    boost: 2,
  }));
  return { from: word?.from ?? pos, options: [...columns, ...STATIC_OPTIONS], validFor: /^\w*$/ };
}

/**
 * useSqlCompletion returns the completion of the statements of a datasource: its tables, their columns and the keys
 * of their maps, read when they are first needed, and the variables of the dashboard.
 */
export function useSqlCompletion(datasource: ClickHouseDatasourceSelectValue | undefined): CompletionSource {
  const queryClient = useQueryClient();
  const source = useSchemaSource(datasource);
  const variables = useContext(VariableContext);
  return useEvent((context: CompletionContext) =>
    completeSql(context, {
      tables: () => queryClient.fetchQuery(tablesQueryOptions(source)),
      columns: (table) => queryClient.fetchQuery(columnsQueryOptions(source, table)),
      mapKeys: (table, column) => queryClient.fetchQuery(mapKeysQueryOptions(source, table, [column], undefined)),
      variables: Object.keys(variables?.state ?? {}),
    }),
  );
}
