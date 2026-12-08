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

import { isMacroName } from '../model/macros';
import { columnExpression } from '../model/schema';
import { isTableName, quoteString } from '../model/sql';
import type {
  ClickHouseQueryBuilderSpec,
  QueryBuilderAggregation,
  QueryBuilderFilter,
  QueryBuilderKind,
} from './query-builder-types';

/** Number of logs returned by a log query that does not set a limit. */
export const DEFAULT_LOG_LIMIT = 1000;

// References to variables: `$name`, `${name}` or `${name:format}`.
const VARIABLE_REFERENCE = /\$\{([A-Za-z_]\w*)(?::[^}]*)?\}|\$([A-Za-z_]\w*)/g;
// The key of a map column, e.g. `SpanAttributes['http.method']`.
const MAP_KEY = /^(`[^`]+`|\w+)\s*\[\s*'((?:[^'\\]|\\.)*)'\s*\]$/;
// A column read as a text, e.g. `toString(SeverityNumber)`.
const TEXT_OF_COLUMN = /^toString\(\s*(`[^`]+`|[A-Za-z_]\w*)\s*\)$/;
const PLAIN_IDENTIFIER = /^[A-Za-z_]\w*$/;
const STRING_LITERAL = /'(?:[^'\\]|\\.)*'/g;
const IDENTIFIER = /`([^`]+)`|[A-Za-z_][\w.]*/g;
// Names a log query reads the time of its rows from: the time column of the logs needs no alias when it has one.
const LOG_TIME_NAME = /^(?:timestamp|log_time|time)$/i;
// Names of the column holding the level of a log.
const LOG_LEVEL_NAME = /^(?:level|severitytext|severity_text|severity)$/i;
const QUANTILES: Record<string, string> = { p50: '0.5', p90: '0.9', p95: '0.95', p99: '0.99' };
// Name of the intervals of a time series query, and the one used when the query reads a column named like it.
const TIME_NAME = 'time';
const TIME_FALLBACK_NAME = 'time_bucket';
// Stacks of the samples of the profiles table of the OpenTelemetry Collector: the frames without a function name,
// e.g. of a stripped binary, are named after their file.
const PROFILE_COLUMNS = [
  "arrayMap((name, file) -> if(name != '', name, file), FunctionNames, MappingFileNames) AS stack",
  'length(TimestampsUnixNano) AS value',
  'SampleType AS name',
  'SampleUnit AS unit',
];

/** A piece of the value of a filter: a text, or a reference to a variable. */
interface ValuePart {
  text: string;
  isVariable: boolean;
}

// Splits a value into its texts and its references to variables. Macros are not variables.
function splitValue(value: string): ValuePart[] {
  const parts: ValuePart[] = [];
  let position = 0;
  for (const match of value.matchAll(VARIABLE_REFERENCE)) {
    const name = match[1] ?? match[2] ?? '';
    if (isMacroName(name)) continue;
    if (match.index > position) parts.push({ text: value.slice(position, match.index), isVariable: false });
    parts.push({ text: name, isVariable: true });
    position = match.index + match[0].length;
  }
  if (position < value.length) parts.push({ text: value.slice(position), isVariable: false });
  return parts;
}

// Writes the pieces of a value as string literals, or as the quoted values of the variables they refer to. A variable
// is never written inside a literal, where its value could end the literal.
function quoteParts(parts: ValuePart[], escape: (text: string) => string = (text) => text): string[] {
  return parts.map((part) => (part.isVariable ? `\${${part.text}:sqlstring}` : quoteString(escape(part.text))));
}

function concat(literals: string[]): string {
  return literals.length === 1 ? (literals[0] ?? "''") : `concat(${literals.join(', ')})`;
}

// The variable a value refers to, when the value is a variable and nothing else.
function isVariable(value: string): boolean {
  const parts = splitValue(value.trim());
  return parts.length === 1 && parts[0]?.isVariable === true;
}

// Writes a value as a string literal. ClickHouse compares numbers and dates with string literals: every value can be
// quoted, whatever the type of its column.
function literal(value: string): string {
  return concat(quoteParts(splitValue(isVariable(value) ? value.trim() : value)));
}

function literalList(value: string): string {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
    .map(literal)
    .join(', ');
}

// A text to look for with LIKE: its wildcards are escaped, and it can be anywhere in the value.
function containsPattern(value: string): string {
  const parts = splitValue(isVariable(value) ? value.trim() : value);
  const [only] = parts;
  if (parts.length === 1 && only && !only.isVariable) return quoteString(`%${escapeLike(only.text)}%`);
  return concat(["'%'", ...quoteParts(parts, escapeLike), "'%'"]);
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, String.raw`\$&`);
}

/** filterCondition writes the condition of a filter, or undefined when the filter is not complete. */
export function filterCondition(filter: QueryBuilderFilter): string | undefined {
  const column = filter.column.trim();
  const { operator, value } = filter;
  if (column === '' || value.trim() === '') return undefined;
  switch (operator) {
    case '=':
    case '!=': {
      if (!isVariable(value)) return `${column} ${operator} ${literal(value)}`;
      // A variable can hold several values. When all of them are selected, the rows are not filtered.
      if (operator === '!=') return `${column} NOT IN (${literal(value)})`;
      return `$__conditionalAll(${column} IN (${literal(value)}), $${splitValue(value.trim())[0]?.text ?? ''})`;
    }
    case 'in':
    case 'not in': {
      const list = literalList(value);
      return list === '' ? undefined : `${column} ${operator === 'in' ? 'IN' : 'NOT IN'} (${list})`;
    }
    case 'contains':
      return `${column} ILIKE ${containsPattern(value)}`;
    case 'not contains':
      return `${column} NOT ILIKE ${containsPattern(value)}`;
    case 'matches':
      return `match(${column}, ${literal(value)})`;
    case 'not matches':
      return `NOT match(${column}, ${literal(value)})`;
    default:
      return `${column} ${operator} ${literal(value)}`;
  }
}

function nonEmpty(expressions: string[] | undefined): string[] {
  return (expressions ?? []).map((expression) => expression.trim()).filter((expression) => expression !== '');
}

function unquoteIdentifier(identifier: string): string {
  return identifier.startsWith('`') ? identifier.slice(1, -1) : identifier;
}

// The names an expression reads: its identifiers, without the texts of its string literals.
function identifiersOf(expression: string): string[] {
  const names: string[] = [];
  for (const match of expression.replace(STRING_LITERAL, "''").matchAll(IDENTIFIER)) {
    const name = match[1] ?? match[0];
    names.push(name);
    // A qualified name, e.g. `table.column`, also reads its last part.
    if (match[1] === undefined && name.includes('.')) names.push(name.slice(name.lastIndexOf('.') + 1));
  }
  return names;
}

interface SelectedExpression {
  /** The expression as written in the SELECT list, with its alias. */
  select: string;
  /** The name the other clauses refer to the expression with. */
  name: string;
  /** The value of the builder the expression computes. */
  aggregation?: QueryBuilderAggregation;
}

/**
 * The names of the columns of a result. ClickHouse reads a name as the alias of the result before the column of the
 * table: an alias named like a column that a filter or a value reads would change what they read, and two columns of
 * a result can not share a name.
 */
class ResultNames {
  private readonly taken = new Set<string>();

  constructor(private readonly expressions: string[]) {}

  /** Reports whether a name is free: not the one of another column of the result, nor read by an expression. */
  isFree(name: string, ownExpression?: string): boolean {
    if (this.taken.has(name)) return false;
    return !this.expressions.some(
      (expression) => expression !== ownExpression && identifiersOf(expression).includes(name),
    );
  }

  take(name: string): void {
    this.taken.add(name);
  }

  /** Returns the name, or the name with the first suffix that makes it one of its own. */
  unique(name: string): string {
    let unique = name;
    for (let suffix = 2; this.taken.has(unique); suffix++) unique = `${name}_${suffix}`;
    this.taken.add(unique);
    return unique;
  }
}

// The names a group can be given, by preference: `SpanAttributes['http.method']` is the `http.method` label, or else
// the `SpanAttributes.http.method` one, and `toString(SeverityNumber)` is the `SeverityNumber` label.
function groupNames(expression: string): string[] {
  const mapKey = MAP_KEY.exec(expression);
  if (mapKey) {
    const key = (mapKey[2] ?? '').replace(/\\(.)/g, '$1');
    return [key, `${unquoteIdentifier(mapKey[1] ?? '')}.${key}`];
  }
  const column = TEXT_OF_COLUMN.exec(expression)?.[1];
  return column === undefined ? [] : [unquoteIdentifier(column)];
}

function selectGroups(expressions: string[], names: ResultNames): SelectedExpression[] {
  const groups: SelectedExpression[] = [];
  for (const expression of new Set(expressions)) {
    const name = groupNames(expression).find((candidate) => names.isFree(candidate, expression));
    if (name === undefined) {
      // The column is named after the expression itself.
      names.take(expression);
      groups.push({ select: expression, name: expression });
    } else {
      names.take(name);
      groups.push({ select: `${expression} AS ${columnExpression(name)}`, name: columnExpression(name) });
    }
  }
  return groups;
}

function aggregationCall(aggregation: QueryBuilderAggregation, rate: string): string | undefined {
  const column = aggregation.column?.trim() ?? '';
  switch (aggregation.function) {
    case 'count':
      return 'count()';
    case 'rate':
      return rate;
    default:
      break;
  }
  if (column === '') return undefined;
  if (aggregation.function === 'count_distinct') return `uniq(${column})`;
  const quantile = QUANTILES[aggregation.function];
  return quantile === undefined ? `${aggregation.function}(${column})` : `quantile(${quantile})(${column})`;
}

/**
 * defaultAlias returns the name of a value without a name of its own: `p95_Duration` for a column,
 * `avg_http_server_duration` for a key of a map, and the function alone otherwise.
 */
export function defaultAlias(aggregation: QueryBuilderAggregation): string {
  const column = aggregation.column?.trim() ?? '';
  if (aggregation.function === 'count' || aggregation.function === 'rate') return aggregation.function;
  const key = MAP_KEY.exec(column)?.[2];
  const subject = key ?? (PLAIN_IDENTIFIER.test(column) ? column : undefined);
  return subject === undefined ? aggregation.function : `${aggregation.function}_${subject.replace(/\W+/g, '_')}`;
}

function selectAggregations(
  aggregations: QueryBuilderAggregation[] | undefined,
  rate: string,
  names: ResultNames,
): SelectedExpression[] {
  const selected: SelectedExpression[] = [];
  for (const aggregation of aggregations ?? []) {
    const call = aggregationCall(aggregation, rate);
    if (call === undefined) continue;
    const name = columnExpression(names.unique(aggregation.alias?.trim() || defaultAlias(aggregation)));
    selected.push({ select: `${call} AS ${name}`, name, aggregation });
  }
  if (selected.length > 0) return selected;
  const name = names.unique('count');
  return [{ select: `count() AS ${name}`, name }];
}

function conditions(builder: ClickHouseQueryBuilderSpec): string[] {
  return (builder.filters ?? []).map(filterCondition).filter((condition) => condition !== undefined);
}

/** builderConditions returns the conditions the rows of a builder query meet: its time range and its filters. */
export function builderConditions(builder: ClickHouseQueryBuilderSpec, time: string): string[] {
  return [...(time === '' ? [] : [`$__timeFilter(${time})`]), ...conditions(builder)];
}

function whereClause(builder: ClickHouseQueryBuilderSpec, time: string): string[] {
  return builderConditions(builder, time).map((condition, index) =>
    index === 0 ? `WHERE ${condition}` : `  AND ${condition}`,
  );
}

function selectClause(expressions: string[]): string[] {
  return [
    'SELECT',
    ...expressions.map((expression, index) => `  ${expression}${index < expressions.length - 1 ? ',' : ''}`),
  ];
}

interface SeriesLayout {
  isTable: boolean;
  names: ResultNames;
  /** Name of the intervals. */
  timeName: string;
  groups: SelectedExpression[];
  aggregations: SelectedExpression[];
}

// The columns of the result of a time series query, and their names. The exemplars of the query name their columns
// the same way, so that they are told which series they belong to.
function seriesLayout(builder: ClickHouseQueryBuilderSpec, time: string): SeriesLayout {
  // Without a time column, the rows can not be put in intervals: the result is a table.
  const isTable = builder.format === 'table' || time === '';
  const groupExpressions = nonEmpty(builder.groupBy);
  const names = new ResultNames([
    time,
    ...groupExpressions,
    ...(builder.filters ?? []).map((filter) => filter.column),
    ...(builder.aggregations ?? []).map((aggregation) => aggregation.column ?? ''),
  ]);
  // The intervals are named "time", unless the query reads a column of this name: its filters would read the
  // intervals instead.
  const timeName = names.isFree(TIME_NAME) ? TIME_NAME : TIME_FALLBACK_NAME;
  if (!isTable) names.take(timeName);
  const groups = selectGroups(groupExpressions, names);
  const aggregations = selectAggregations(
    builder.aggregations,
    isTable
      ? 'count() / greatest(toUnixTimestamp($__toTime) - toUnixTimestamp($__fromTime), 1)'
      : 'count() / $__interval_s',
    names,
  );
  return { isTable, names, timeName, groups, aggregations };
}

function buildTimeSeriesQuery(builder: ClickHouseQueryBuilderSpec, time: string): string {
  const { isTable, timeName, groups, aggregations } = seriesLayout(builder, time);
  const groupNamesList = groups.map((group) => group.name);
  const lines = [
    ...selectClause([
      ...(isTable ? [] : [`$__timeInterval(${time}) AS ${timeName}`]),
      ...groups.map((group) => group.select),
      ...aggregations.map((aggregation) => aggregation.select),
    ]),
    `FROM ${builder.table}`,
    ...whereClause(builder, time),
  ];
  if (!isTable) {
    lines.push(`GROUP BY ${[timeName, ...groupNamesList].join(', ')}`, `ORDER BY ${timeName}`);
  } else {
    if (groupNamesList.length > 0) lines.push(`GROUP BY ${groupNamesList.join(', ')}`);
    // The groups with the highest values first.
    lines.push(`ORDER BY ${aggregations[0]?.name ?? 'count'} DESC`);
    if (builder.limit !== undefined) lines.push(`LIMIT ${builder.limit}`);
  }
  return lines.join('\n');
}

function buildLogQuery(builder: ClickHouseQueryBuilderSpec, time: string): string {
  const columns = nonEmpty(builder.columns);
  // The time of a log is read from a column with a usual name.
  const timeColumn = time === '' || LOG_TIME_NAME.test(time) ? time : `${time} AS timestamp`;
  let selected: string[];
  if (columns.length === 0) {
    selected = timeColumn === time ? ['*'] : [timeColumn, '*'];
  } else {
    selected = time === '' || columns.includes(time) ? columns : [timeColumn, ...columns];
  }
  return [
    `SELECT ${selected.join(', ')}`,
    `FROM ${builder.table}`,
    ...whereClause(builder, time),
    ...(time === '' ? [] : [`ORDER BY ${time} DESC`]),
    `LIMIT ${builder.limit ?? DEFAULT_LOG_LIMIT}`,
  ].join('\n');
}

function buildTraceQuery(builder: ClickHouseQueryBuilderSpec, time: string): string {
  // A trace search returns the "TraceId" and the "Timestamp" of the matching spans: the time of the spans is their
  // "Timestamp" column, as in the OpenTelemetry tables, unless another one is set.
  const timestamp = time === '' || time === 'Timestamp' ? 'Timestamp' : `${time} AS Timestamp`;
  return [`SELECT TraceId, ${timestamp}`, `FROM ${builder.table}`, ...whereClause(builder, time || 'Timestamp')].join(
    '\n',
  );
}

function buildProfileQuery(builder: ClickHouseQueryBuilderSpec, time: string): string {
  return [
    ...selectClause([...(time === '' ? [] : [`${time} AS time`]), ...PROFILE_COLUMNS]),
    `FROM ${builder.table}`,
    ...whereClause(builder, time),
  ].join('\n');
}

// Values whose exemplars are rows of the table: one of the values the rows of an interval are summed up by.
const EXEMPLAR_FUNCTIONS = new Set<QueryBuilderAggregation['function']>([
  'avg',
  'min',
  'max',
  'p50',
  'p90',
  'p95',
  'p99',
]);
// Exemplars per interval, and in all: the rows with the highest values.
const EXEMPLARS_PER_INTERVAL = 2;
const MAX_EXEMPLARS = 300;

/**
 * buildExemplarQuery writes the exemplar query of a time series query of the builder: for each interval, the rows
 * with the highest value of the first value computed from a column, such as the slowest spans for a percentile of
 * their duration, with the trace and the span they come from. Their columns are named like the ones of the series,
 * so that each exemplar is drawn on its series. It returns undefined when the query has no such value, or is a table.
 *
 * The rows are read with their `TraceId` and `SpanId` columns: the table has to have them, as the traces of the
 * OpenTelemetry Collector do.
 */
export function buildExemplarQuery(builder: ClickHouseQueryBuilderSpec): string | undefined {
  const time = builder.timeColumn?.trim() ?? '';
  if (!isTableName(builder.table) || time === '' || builder.format === 'table') return undefined;
  const { names, timeName, groups, aggregations } = seriesLayout(builder, time);
  const selected = aggregations.find(
    ({ aggregation }) => aggregation && EXEMPLAR_FUNCTIONS.has(aggregation.function) && aggregation.column?.trim(),
  );
  const column = selected?.aggregation?.column?.trim();
  if (selected === undefined || column === undefined || !names.isFree('value')) return undefined;
  return [
    ...selectClause([
      `${time} AS ${timeName}`,
      ...groups.map((group) => group.select),
      `${column} AS value`,
      // With several values, the series are told apart by the name of their value.
      ...(aggregations.length > 1 ? [`${quoteString(unquoteIdentifier(selected.name))} AS __name__`] : []),
      'TraceId AS trace_id',
      'SpanId AS span_id',
    ]),
    `FROM ${builder.table}`,
    ...whereClause(builder, time),
    'ORDER BY value DESC',
    `LIMIT ${EXEMPLARS_PER_INTERVAL} BY $__timeInterval(${time})`,
    `LIMIT ${MAX_EXEMPLARS}`,
  ].join('\n');
}

/**
 * buildLogVolumeQuery writes the statement counting the logs of a log query of the builder over time, split by
 * the values of an expression of the table, or else by level when the query returns the level of the logs. It returns undefined when the logs have no time.
 */
export function buildLogVolumeQuery(builder: ClickHouseQueryBuilderSpec, groupBy?: string): string | undefined {
  const time = builder.timeColumn?.trim() ?? '';
  if (!isTableName(builder.table) || time === '') return undefined;
  const level = groupBy?.trim() || nonEmpty(builder.columns).find((column) => LOG_LEVEL_NAME.test(column));
  // The levels are written in lower case, so that the ones of the services writing them differently add up: the
  // values of another expression are left as they are.
  const levelText = groupBy?.trim() ? `ifNull(toString(${level}), '')` : `lower(ifNull(toString(${level}), ''))`;
  // The logs are read in a subquery, with names of their own: the filters read the columns of the table.
  const lines = ['SELECT', `  $__timeInterval(__time) AS time,`];
  if (level !== undefined) {
    // Lower case, so that the logs of services writing their levels differently, e.g. ERROR and error, add up.
    lines.push(`  if(__level = '', 'unknown', __level) AS level,`);
  }
  lines.push(
    '  count() AS logs',
    'FROM (',
    `SELECT ${time} AS __time${level === undefined ? '' : `, ${levelText} AS __level`}`,
    `FROM ${builder.table}`,
    ...whereClause(builder, time),
    ')',
    `GROUP BY ${level === undefined ? 'time' : 'time, level'}`,
    'ORDER BY time',
  );
  return lines.join('\n');
}

/**
 * withQuery returns the spec of a query with a new statement, and with the state of the builder when the builder
 * wrote the statement. A statement written by hand has no builder.
 */
export function withQuery<Spec extends { query: string; builder?: ClickHouseQueryBuilderSpec }>(
  spec: Spec,
  query: string,
  builder: ClickHouseQueryBuilderSpec | undefined,
): Spec {
  const { builder: _previous, ...rest } = spec;
  return { ...rest, query, ...(builder !== undefined && { builder }) } as Spec;
}

/**
 * buildQuery writes the statement of a query from the state of the query builder. It returns an empty statement
 * until a table is selected.
 */
export function buildQuery(kind: QueryBuilderKind, builder: ClickHouseQueryBuilderSpec): string {
  if (!isTableName(builder.table)) return '';
  const time = builder.timeColumn?.trim() ?? '';
  switch (kind) {
    case 'logs':
      return buildLogQuery(builder, time);
    case 'traces':
      return buildTraceQuery(builder, time);
    case 'profiles':
      return buildProfileQuery(builder, time);
    default:
      return buildTimeSeriesQuery(builder, time);
  }
}
