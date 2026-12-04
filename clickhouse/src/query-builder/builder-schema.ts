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

import { formatValue } from '@perses-dev/components';

import { isArrayType } from '../model/click-house-types';
import type { ColumnInfo, MapKey, Signal, TableInfo, TableRef, TimeScope } from '../model/schema';
import {
  columnExpression,
  guessSignal,
  isMapType,
  isTextType,
  mapKeyExpression,
  tableQueryName,
} from '../model/schema';
import { isTableName } from '../model/sql';
import type { SchemaSource } from '../model/use-schema';
import type { SuggestOption } from './SuggestInput';

/** What the fields of the query builder know about the table of the query, to suggest its columns and values. */
export interface BuilderSchema {
  source: SchemaSource;
  /** Table of the query, when its name is a valid one. */
  table: TableRef | undefined;
  /** Time range the suggested values are read from, when the table has a time column. */
  time: TimeScope | undefined;
  /** The columns of the table and the keys of its map columns, as expressions of a query. */
  columnOptions: SuggestOption[];
  isLoading: boolean;
}

/** formatRowCount writes a number of rows in a compact way, e.g. `1.2M`. */
export function formatRowCount(rows: number): string {
  return formatValue(rows, { unit: 'decimal', shortValues: true });
}

/** tableOptions lists the tables a query can name, the ones holding the expected telemetry first in their database. */
export function tableOptions(tables: TableInfo[], signal: Signal | undefined): SuggestOption[] {
  const rank = (table: TableInfo): number => (signal !== undefined && guessSignal(table.name) === signal ? 0 : 1);
  return (
    tables
      // The builder writes plain table names.
      .filter((table) => isTableName(tableQueryName(table)))
      // Tables come sorted by database: the sort is stable, and only moves them within their database.
      .toSorted((a, b) => (a.database === b.database ? rank(a) - rank(b) : 0))
      .map((table) => ({
        value: tableQueryName(table),
        group: table.database,
        hint: table.rows === undefined ? table.engine : `${formatRowCount(table.rows)} rows`,
      }))
  );
}

/** columnOptions lists the columns of a table, then the keys of each of its map columns. */
export function columnOptions(columns: ColumnInfo[], mapKeys: MapKey[]): SuggestOption[] {
  const options: SuggestOption[] = columns.map((column) => ({
    value: columnExpression(column.name),
    group: 'Columns',
    hint: column.type,
  }));
  for (const column of columns) {
    if (!isMapType(column.type)) continue;
    for (const { key } of mapKeys.filter((mapKey) => mapKey.column === column.name)) {
      options.push({ value: mapKeyExpression(column.name, key), group: column.name });
    }
  }
  return options;
}

/**
 * groupOptions lists what the rows of a table can be grouped by: its columns, then the keys of each of its map
 * columns. A time series query reads its numeric columns as values: a column that is not a text is grouped as a
 * text, so that its values name the series.
 */
export function groupOptions(columns: ColumnInfo[], mapKeys: MapKey[]): SuggestOption[] {
  const options: SuggestOption[] = [];
  for (const option of columnOptions(columns, mapKeys)) {
    const type = option.hint;
    if (type === undefined || isTextType(type)) {
      options.push(option);
    } else if (!isMapType(type) && !isArrayType(type)) {
      options.push({ ...option, value: `toString(${option.value})` });
    }
  }
  return options;
}
