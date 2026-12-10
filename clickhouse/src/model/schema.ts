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

import type { AbsoluteTimeRange } from '@perses-dev/spec';

import type { ClickHouseClient } from './click-house-client';
import { unwrapType } from './click-house-types';
import { isTableName, quoteIdentifier, quoteString } from './sql';
import { toNumber, toText } from './values';

/** Databases of ClickHouse itself, left out of the tables to explore. */
const SYSTEM_DATABASES = ['system', 'INFORMATION_SCHEMA', 'information_schema'];
const MAX_TABLES = 5000;
/** Number of rows the keys and the values of a column are read from: enough to suggest the usual ones. */
const SAMPLE_ROWS = 100_000;
/** The `log_comment` of the queries reading the schema of a datasource and suggesting its values. */
export const SCHEMA_COMMENT = 'perses:schema';
const MAX_KEYS = 500;
const MAX_VALUES = 100;
const PLAIN_IDENTIFIER = /^[A-Za-z_]\w*$/;
// Names of the time column of a table, by priority, compared case-insensitively.
const TIME_COLUMN_NAMES = ['timestamp', 'timeunix', 'time', 'event_time', 'ts'];

/** The kind of telemetry a table holds, in the schema of the ClickHouse exporter of the OpenTelemetry Collector. */
export type Signal = 'logs' | 'traces' | 'metrics' | 'profiles';

/** A table, by its name and its database. Without a database, it is in the one of the datasource. */
export interface TableRef {
  database?: string;
  name: string;
}

export interface TableInfo extends TableRef {
  database: string;
  engine: string;
  /** Number of rows and size of the table. Unknown for views. */
  rows?: number;
  bytes?: number;
  comment: string;
  sortingKey: string;
  /** True when the table is in the database of the datasource: queries can name it without its database. */
  isInDefaultDatabase: boolean;
}

export interface ColumnInfo {
  name: string;
  type: string;
  comment: string;
  isInSortingKey: boolean;
  isInPartitionKey: boolean;
}

/** A value of a column, or a key of a map column, with the number of sampled rows holding it. */
export interface ValueCount {
  value: string;
  rows: number;
}

/** A key of a map column. */
export interface MapKey {
  column: string;
  key: string;
  /** True when the values of the key in the sample are numbers, apart from empty ones: a map of texts may hold numbers. */
  isNumeric?: boolean;
}

/** The time column of a table and the time range its rows are read from. */
export interface TimeScope {
  column: string;
  range: AbsoluteTimeRange;
}

/**
 * parseTableName reads a table as written in a query: `table` or `database.table`. It returns undefined when the
 * text is not a plain table name.
 */
export function parseTableName(table: string | undefined): TableRef | undefined {
  if (table === undefined || !isTableName(table)) return undefined;
  const [first = '', second] = table.split('.');
  return second === undefined ? { name: first } : { database: first, name: second };
}

/** tableQueryName writes a table as a query names it: without its database when it is the one of the datasource. */
export function tableQueryName(table: TableInfo): string {
  return table.isInDefaultDatabase ? table.name : `${table.database}.${table.name}`;
}

/** columnExpression writes a column name as an expression of a query, quoted when it is not a plain identifier. */
export function columnExpression(name: string): string {
  return PLAIN_IDENTIFIER.test(name) ? name : quoteIdentifier(name);
}

/** mapKeyExpression writes the expression reading a key of a map column, e.g. `SpanAttributes['http.method']`. */
export function mapKeyExpression(column: string, key: string): string {
  return `${columnExpression(column)}[${quoteString(key)}]`;
}

/** isMapType reports whether the values of the type are maps, such as the attributes of OpenTelemetry. */
export function isMapType(type: string): boolean {
  return unwrapType(type).startsWith('Map(');
}

/**
 * isDateTimeType reports whether the values of the type are date/times. Dates are not: a day can not be compared
 * with the bounds of a time range, which are times.
 */
export function isDateTimeType(type: string): boolean {
  return unwrapType(type).startsWith('DateTime');
}

/** isTextType reports whether the values of the type are texts, which the time series queries read as labels. */
export function isTextType(type: string): boolean {
  return /^(?:String|FixedString|Enum)/.test(unwrapType(type));
}

/**
 * detectTimeColumn returns the column holding the time of the rows of a table: a date/time column with a usual name,
 * else the first one of the sorting key, else the first one. A table that only has dates has no time column.
 */
export function detectTimeColumn(columns: ColumnInfo[]): string | undefined {
  const timeColumns = columns.filter((column) => isDateTimeType(column.type));
  for (const name of TIME_COLUMN_NAMES) {
    const named = timeColumns.find((column) => column.name.toLowerCase() === name);
    if (named) return named.name;
  }
  return (timeColumns.find((column) => column.isInSortingKey) ?? timeColumns[0])?.name;
}

/** detectSignal tells the telemetry a table holds from its columns, when it follows the OpenTelemetry schema. */
export function detectSignal(columns: ColumnInfo[]): Signal | undefined {
  const names = new Set(columns.map((column) => column.name.toLowerCase()));
  const has = (...expected: string[]): boolean => expected.every((name) => names.has(name));
  if (has('functionnames', 'sampletype')) return 'profiles';
  if (has('traceid', 'spanid', 'spanname', 'duration')) return 'traces';
  if (has('metricname', 'timeunix')) return 'metrics';
  if (has('body') && (has('severitytext') || has('severitynumber'))) return 'logs';
  return undefined;
}

/** guessSignal tells the telemetry a table probably holds from its name, before its columns are known. */
export function guessSignal(tableName: string): Signal | undefined {
  const name = tableName.toLowerCase();
  if (name.includes('profile')) return 'profiles';
  if (name.includes('trace') || name.includes('span')) return 'traces';
  if (name.includes('metric')) return 'metrics';
  if (name.includes('log')) return 'logs';
  return undefined;
}

function tableSource(table: TableRef): string {
  const name = quoteIdentifier(table.name);
  return table.database === undefined ? name : `${quoteIdentifier(table.database)}.${name}`;
}

/**
 * whereClause keeps the rows of the time range, when the table has a time column, that meet every condition: the
 * suggestions of a field follow the fields set before it, e.g. the values of a filter follow the filters above it.
 */
function whereClause(time: TimeScope | undefined, conditions: string[] = []): string {
  const all = conditions.map((condition) => `(${condition})`);
  if (time) {
    const start = Math.floor(time.range.start.getTime() / 1000);
    const end = Math.ceil(time.range.end.getTime() / 1000);
    all.unshift(`${time.column} >= toDateTime(${start}) AND ${time.column} <= toDateTime(${end})`);
  }
  return all.length === 0 ? '' : `WHERE ${all.join(' AND ')}`;
}

function toBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

/** tablesQuery lists the tables of every database but the ones of ClickHouse itself. */
export function tablesQuery(): string {
  return [
    'SELECT database, name, engine, total_rows, total_bytes, comment, sorting_key,',
    '  database = currentDatabase() AS is_default',
    'FROM system.tables',
    `WHERE database NOT IN (${SYSTEM_DATABASES.map(quoteString).join(', ')}) AND NOT is_temporary`,
    'ORDER BY is_default DESC, database, name',
    `LIMIT ${MAX_TABLES}`,
  ].join('\n');
}

/** listTables returns the tables a datasource can read, the ones of its database first. */
export async function listTables(client: ClickHouseClient, signal?: AbortSignal): Promise<TableInfo[]> {
  const response = await client.query({ query: tablesQuery(), signal, comment: SCHEMA_COMMENT });
  // In the order of the columns of the query.
  return response.rows.map(([database, name, engine, rows, bytes, comment, sortingKey, isDefault]) => ({
    database: toText(database),
    name: toText(name),
    engine: toText(engine),
    rows: toNumber(rows) ?? undefined,
    bytes: toNumber(bytes) ?? undefined,
    comment: toText(comment),
    sortingKey: toText(sortingKey),
    isInDefaultDatabase: toBoolean(isDefault),
  }));
}

/** columnsQuery lists the columns of a table, in their order. */
export function columnsQuery(table: TableRef): string {
  const database = table.database === undefined ? 'currentDatabase()' : quoteString(table.database);
  return [
    'SELECT name, type, comment, is_in_sorting_key, is_in_partition_key',
    'FROM system.columns',
    `WHERE database = ${database} AND table = ${quoteString(table.name)}`,
    'ORDER BY position',
  ].join('\n');
}

/** listColumns returns the columns of a table. */
export async function listColumns(
  client: ClickHouseClient,
  table: TableRef,
  signal?: AbortSignal,
): Promise<ColumnInfo[]> {
  const response = await client.query({ query: columnsQuery(table), signal, comment: SCHEMA_COMMENT });
  return response.rows.map(([name, type, comment, isInSortingKey, isInPartitionKey]) => ({
    name: toText(name),
    type: toText(type),
    comment: toText(comment),
    isInSortingKey: toBoolean(isInSortingKey),
    isInPartitionKey: toBoolean(isInPartitionKey),
  }));
}

/**
 * mapKeysQuery lists the keys of map columns, the most frequent ones first, and tells the ones holding numbers. They
 * are read from a sample of the rows: a table has no list of the keys of its maps.
 */
export function mapKeysQuery(table: TableRef, columns: string[], time?: TimeScope, conditions?: string[]): string {
  const names = columns.map(columnExpression);
  const entries = columns.map((column, index) => {
    const name = names[index] ?? '';
    // Empty values tell nothing: a key whose values are all empty is not numeric.
    const isNumeric = "if(toString(v) = '', NULL, isNotNull(toFloat64OrNull(toString(v))))";
    return `arrayMap((k, v) -> (${quoteString(column)}, k, ${isNumeric}), mapKeys(${name}), mapValues(${name}))`;
  });
  return [
    'SELECT entry.1 AS map_column, entry.2 AS map_key, count() AS rows, min(entry.3) AS is_numeric',
    `FROM (SELECT arrayJoin(arrayConcat(${entries.join(', ')})) AS entry`,
    `  FROM (SELECT ${names.join(', ')} FROM ${tableSource(table)} ${whereClause(time, conditions)} LIMIT ${SAMPLE_ROWS}))`,
    'GROUP BY map_column, map_key',
    'ORDER BY rows DESC, map_column, map_key',
    `LIMIT ${MAX_KEYS}`,
  ].join('\n');
}

/** listMapKeys returns the keys found in map columns of a table, the most frequent ones first. */
export async function listMapKeys(
  client: ClickHouseClient,
  table: TableRef,
  columns: string[],
  time?: TimeScope,
  signal?: AbortSignal,
  conditions?: string[],
): Promise<MapKey[]> {
  if (columns.length === 0) return [];
  const response = await client.query({
    query: mapKeysQuery(table, columns, time, conditions),
    signal,
    comment: SCHEMA_COMMENT,
  });
  // In the order of the columns of the query.
  return response.rows.map(([column, key, _rows, isNumeric]) => ({
    column: toText(column),
    key: toText(key),
    isNumeric: toBoolean(isNumeric),
  }));
}

/**
 * valuesQuery lists the values of an expression, such as a column or a key of a map column, the most frequent ones
 * first. They are read from a sample of the rows, so that it stays fast on a large table.
 */
export function valuesQuery(table: TableRef, expression: string, time?: TimeScope, conditions?: string[]): string {
  return [
    'SELECT toString(sampled) AS value, count() AS rows',
    `FROM (SELECT ${expression} AS sampled FROM ${tableSource(table)} ${whereClause(time, conditions)} LIMIT ${SAMPLE_ROWS})`,
    'GROUP BY value',
    'ORDER BY rows DESC, value',
    `LIMIT ${MAX_VALUES}`,
  ].join('\n');
}

/** listValues returns the usual values of an expression of a table, the most frequent ones first. */
export async function listValues(
  client: ClickHouseClient,
  table: TableRef,
  expression: string,
  time?: TimeScope,
  signal?: AbortSignal,
  conditions?: string[],
): Promise<ValueCount[]> {
  const response = await client.query({
    query: valuesQuery(table, expression, time, conditions),
    signal,
    comment: SCHEMA_COMMENT,
  });
  return response.rows.map((row) => ({ value: toText(row[0]), rows: toNumber(row[1]) ?? 0 }));
}

/** sampleQuery reads a few rows of a table: the most recent ones of the time range when it has a time column. */
export function sampleQuery(table: TableRef, limit: number, time?: TimeScope): string {
  return [
    `SELECT * FROM ${tableSource(table)}`,
    whereClause(time),
    time ? `ORDER BY ${time.column} DESC` : '',
    `LIMIT ${limit}`,
  ]
    .filter((line) => line !== '')
    .join('\n');
}

// Suffix of the tables in which ClickStack counts the values of the columns of a table, by quarter of an hour.
const ROLLUP_SUFFIX = '_kv_rollup_15m';
// A column, or the key of a map column, as the rollup tables of ClickStack identify them.
const PLAIN_COLUMN = /^`?([A-Za-z_][\w.]*)`?$/;
const MAP_KEY_OF = /^`?([A-Za-z_]\w*)`?\s*\[\s*'((?:[^'\\]|\\.)*)'\s*\]$/;

/**
 * rollupTableOf returns the table in which ClickStack counts the values of the columns of a table, e.g.
 * `otel_logs_kv_rollup_15m` for `otel_logs`, when the datasource has one.
 */
export function rollupTableOf(tables: TableInfo[], table: TableRef): TableRef | undefined {
  const name = `${table.name}${ROLLUP_SUFFIX}`;
  const rollup = tables.find(
    (candidate) =>
      candidate.name === name &&
      (table.database === undefined ? candidate.isInDefaultDatabase : candidate.database === table.database),
  );
  return rollup && { database: rollup.database, name: rollup.name };
}

/**
 * rollupValuesQuery lists the values of a column, or of a key of a map column, the most frequent ones first, from a
 * rollup table of ClickStack: they are counted in advance, rather than on a sample of the rows. It returns undefined
 * for an expression the rollup can not count.
 */
export function rollupValuesQuery(rollup: TableRef, expression: string, time?: TimeScope): string | undefined {
  const mapKey = MAP_KEY_OF.exec(expression.trim());
  const column = mapKey ? undefined : PLAIN_COLUMN.exec(expression.trim())?.[1];
  if (!mapKey && column === undefined) return undefined;
  const identifier = mapKey ? (mapKey[1] ?? '') : 'NativeColumn';
  const key = mapKey ? (mapKey[2] ?? '').replace(/\\(.)/g, '$1') : (column ?? '');
  const conditions = [`ColumnIdentifier = ${quoteString(identifier)}`, `Key = ${quoteString(key)}`];
  if (time) {
    const start = Math.floor(time.range.start.getTime() / 1000);
    const end = Math.ceil(time.range.end.getTime() / 1000);
    conditions.push(`Timestamp >= toStartOfFifteenMinutes(toDateTime(${start}))`, `Timestamp <= toDateTime(${end})`);
  }
  return [
    'SELECT Value AS value, sum(count) AS rows',
    `FROM ${tableSource(rollup)}`,
    `WHERE ${conditions.join(' AND ')}`,
    'GROUP BY value',
    'ORDER BY rows DESC, value',
    `LIMIT ${MAX_VALUES}`,
  ].join('\n');
}

/** listRollupValues returns the values of an expression counted by a rollup table, or none it does not count. */
export async function listRollupValues(
  client: ClickHouseClient,
  rollup: TableRef,
  expression: string,
  time?: TimeScope,
  signal?: AbortSignal,
): Promise<ValueCount[]> {
  const query = rollupValuesQuery(rollup, expression, time);
  if (query === undefined) return [];
  const response = await client.query({ query, signal, comment: SCHEMA_COMMENT });
  return response.rows.map((row) => ({ value: toText(row[0]), rows: toNumber(row[1]) ?? 0 }));
}
