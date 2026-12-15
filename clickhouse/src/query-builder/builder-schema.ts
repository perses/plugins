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

import { isArrayType, isNumericType, isTimeType } from '../model/click-house-types';
import type { ColumnInfo, MapKey, Signal, TableInfo, TableRef, TimeScope } from '../model/schema';
import {
  columnExpression,
  detectSignal,
  guessSignal,
  isMapType,
  isTextType,
  mapKeyExpression,
  tableQueryName,
} from '../model/schema';
import { isTableName } from '../model/sql';
import type { SchemaSource } from '../model/use-schema';
import { filterCondition } from './build-query';
import type { AggregationFunction, QueryBuilderFilter } from './query-builder-types';
import { needsNumbers } from './query-builder-types';
import type { SuggestOption } from './SuggestInput';

/** What the fields of the query builder know about the table of the query, to suggest its columns and values. */
export interface BuilderSchema {
  source: SchemaSource;
  /** Table of the query, when its name is a valid one. */
  table: TableRef | undefined;
  /** Time range the suggested values are read from, when the table has a time column. */
  time: TimeScope | undefined;
  columns: ColumnInfo[];
  /** Keys of the map columns, in the rows meeting every filter. */
  mapKeys: MapKey[];
  /** The columns of the table and the keys of its map columns, as expressions of a query. */
  columnOptions: SuggestOption[];
  /** The variables of the dashboard, which a filter can match. */
  variableOptions: SuggestOption[];
  isLoading: boolean;
}

/**
 * suggestionConditions returns the conditions of the complete filters, to read the suggestions of the fields after
 * them from the rows meeting them. A filter on a variable is left out: suggestions are read without the variables.
 */
export function suggestionConditions(filters: QueryBuilderFilter[]): string[] {
  return filters
    .filter((filter) => !filter.column.includes('$') && !filter.value.includes('$'))
    .map(filterCondition)
    .filter((condition) => condition !== undefined);
}

/** variableOptions suggests the variables of a dashboard as the value of a filter. */
export function variableOptions(names: string[]): SuggestOption[] {
  return names.map((name) => ({ value: `$${name}`, group: 'Variables', hint: 'selected values' }));
}

// The type of the values of a map type, e.g. `Float64` for `Map(LowCardinality(String), Float64)`.
function mapValueType(type: string): string | undefined {
  const inner = /^Map\((.*)\)$/.exec(type.trim())?.[1];
  if (inner === undefined) return undefined;
  let depth = 0;
  for (let index = 0; index < inner.length; index++) {
    const char = inner[index];
    if (char === '(') depth++;
    else if (char === ')') depth--;
    else if (char === ',' && depth === 0) return inner.slice(index + 1).trim();
  }
  return undefined;
}

/**
 * aggregationOptions lists what an aggregation can read. Sums, averages, extremes and quantiles read numbers: the
 * numeric columns, then the keys of the maps holding numbers, converted to numbers when the map holds texts, like the
 * attributes of OpenTelemetry. The durations of the spans, in nanoseconds, are also suggested in milliseconds.
 */
export function aggregationOptions(
  aggregation: AggregationFunction,
  columns: ColumnInfo[],
  mapKeys: MapKey[],
): SuggestOption[] {
  const meaningful = meaningfulColumns(columns);
  if (!needsNumbers(aggregation)) return columnOptions(meaningful, mapKeys);
  const options: SuggestOption[] = [];
  for (const column of meaningful) {
    if (!isNumericType(column.type) || column.type.includes('Bool')) continue;
    const expression = columnExpression(column.name);
    options.push({ value: expression, group: 'Columns', hint: column.type });
    if (column.name === 'Duration') {
      options.push({ value: `${expression} / 1e6`, group: 'Columns', hint: 'in milliseconds' });
    }
  }
  for (const column of mapColumns(meaningful)) {
    const valueType = mapValueType(column.type);
    const holdsNumbers = valueType !== undefined && isNumericType(valueType);
    for (const mapKey of mapKeys) {
      if (mapKey.column !== column.name) continue;
      const expression = mapKeyExpression(column.name, mapKey.key);
      // A map of texts may hold numbers, e.g. the status code of an HTTP request: they are read as numbers.
      if (holdsNumbers) options.push({ value: expression, group: column.name });
      else if (mapKey.isNumeric) options.push({ value: `toFloat64OrNull(${expression})`, group: column.name });
    }
  }
  return options;
}

// Columns of the OpenTelemetry tables telling how a row was written, rather than what it describes or measures.
const OTEL_BOOKKEEPING_COLUMNS = new Set(['flags', 'scopedroppedattrcount', 'aggregationtemporality', 'ismonotonic']);

// The columns worth suggesting: the bookkeeping columns of the OpenTelemetry tables are left out.
function meaningfulColumns(columns: ColumnInfo[]): ColumnInfo[] {
  if (detectSignal(columns) === undefined) return columns;
  return columns.filter((column) => !OTEL_BOOKKEEPING_COLUMNS.has(column.name.toLowerCase()));
}

// Texts with few values, such as the name of a service, make the usual groups: identifiers come after them.
function fewValues(option: SuggestOption): number {
  return /LowCardinality|Enum/.test(option.hint ?? '') ? 0 : 1;
}

// The attributes of the resource and of the scope that wrote the rows, e.g. the host, are the same for many rows.
function isShared(column: ColumnInfo): number {
  return /^(?:Resource|Scope)/.test(column.name) ? 1 : 0;
}

// The map columns of a table, the attributes of the rows first.
function mapColumns(columns: ColumnInfo[]): ColumnInfo[] {
  return columns.filter((column) => isMapType(column.type)).toSorted((x, y) => isShared(x) - isShared(y));
}

// Keys of a map column, as expressions of a query.
function mapKeyOptions(column: ColumnInfo, mapKeys: MapKey[]): SuggestOption[] {
  return mapKeys
    .filter((mapKey) => mapKey.column === column.name)
    .map(({ key }) => ({ value: mapKeyExpression(column.name, key), group: column.name }));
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

/** columnOptions lists the columns of a table, then the keys of its map columns, the attributes of the rows first. */
export function columnOptions(columns: ColumnInfo[], mapKeys: MapKey[]): SuggestOption[] {
  const options: SuggestOption[] = columns.map((column) => ({
    value: columnExpression(column.name),
    group: 'Columns',
    hint: column.type,
  }));
  for (const column of mapColumns(columns)) {
    options.push(...mapKeyOptions(column, mapKeys));
  }
  return options;
}

/**
 * groupOptions lists what the rows of a table can be grouped by: its text columns, the ones with few values first, the
 * keys of its map columns, then its other columns. A time series query reads its numeric columns as values: a column that is not a text is grouped
 * as a text, so that its values name the series. Times, and the measures of the metric tables, make no groups.
 */
export function groupOptions(columns: ColumnInfo[], mapKeys: MapKey[]): SuggestOption[] {
  const meaningful = meaningfulColumns(columns);
  const isMetrics = detectSignal(columns) === 'metrics';
  const texts: SuggestOption[] = [];
  const others: SuggestOption[] = [];
  for (const column of meaningful) {
    const value = columnExpression(column.name);
    if (isTextType(column.type)) {
      texts.push({ value, group: 'Columns', hint: column.type });
    } else if (
      !isMapType(column.type) &&
      !isArrayType(column.type) &&
      !isTimeType(column.type) &&
      !(isMetrics && isNumericType(column.type))
    ) {
      others.push({ value: `toString(${value})`, group: 'Other columns', hint: column.type });
    }
  }
  const keys = mapColumns(meaningful).flatMap((column) => mapKeyOptions(column, mapKeys));
  return [...texts.toSorted((a, b) => fewValues(a) - fewValues(b)), ...keys, ...others];
}
