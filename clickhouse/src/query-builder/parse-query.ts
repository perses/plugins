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

import { isTableName, stripFormat } from '../model/sql';
import { buildQuery, DEFAULT_LOG_LIMIT, defaultAlias } from './build-query';
import type {
  AggregationFunction,
  ClickHouseQueryBuilderSpec,
  FilterOperator,
  QueryBuilderAggregation,
  QueryBuilderFilter,
  QueryBuilderKind,
} from './query-builder-types';

/**
 * The result of reading a statement into the state of the builder: the state, or why the builder can not write the
 * statement.
 */
export type ParsedQuery = { builder: ClickHouseQueryBuilderSpec } | { reason: string };

type TokenKind = 'word' | 'string' | 'quoted' | 'variable' | 'number' | 'symbol';

interface Token {
  kind: TokenKind;
  text: string;
  start: number;
  end: number;
}

/** A part of a statement: the tokens from `from` to `to`, excluded. */
interface Range {
  from: number;
  to: number;
}

/** Thrown when the builder can not write a statement: its message tells why. */
class Unsupported extends Error {}

const SYMBOLS = [
  '<=',
  '>=',
  '!=',
  '<>',
  '==',
  '->',
  '||',
  '(',
  ')',
  '[',
  ']',
  ',',
  '=',
  '<',
  '>',
  '+',
  '-',
  '*',
  '/',
  '%',
  ';',
  ':',
  '.',
  '?',
];
const WORD = /[A-Za-z_$][\w.$]*/y;
const NUMBER = /\d+(?:\.\d+)?(?:e[+-]?\d+)?/iy;
// Clauses the builder does not write.
const UNSUPPORTED_CLAUSES: Record<string, string> = {
  PREWHERE: 'PREWHERE',
  HAVING: 'HAVING',
  UNION: 'UNION',
  JOIN: 'a join',
  ARRAY: 'ARRAY JOIN',
  WITH: 'WITH',
  SETTINGS: 'SETTINGS',
  OFFSET: 'OFFSET',
  FINAL: 'FINAL',
  SAMPLE: 'SAMPLE',
  INTO: 'INTO',
  DISTINCT: 'DISTINCT',
  QUALIFY: 'QUALIFY',
  WINDOW: 'WINDOW',
};
const CLAUSES = ['SELECT', 'FROM', 'WHERE', 'GROUP', 'ORDER', 'LIMIT'] as const;
type Clause = (typeof CLAUSES)[number];
const QUANTILE_FUNCTIONS: Record<string, AggregationFunction> = {
  '0.5': 'p50',
  '0.9': 'p90',
  '0.95': 'p95',
  '0.99': 'p99',
};
const SIMPLE_FUNCTIONS: Record<string, AggregationFunction> = {
  sum: 'sum',
  avg: 'avg',
  min: 'min',
  max: 'max',
  uniq: 'count_distinct',
  countdistinct: 'count_distinct',
};
const TABLE_RATE = 'count()/greatest(toUnixTimestamp($__toTime)-toUnixTimestamp($__fromTime),1)';
// A reference to a variable inside a text: the builder would read it as the variable.
const VARIABLE_IN_TEXT = /\$[A-Za-z_{]/;

function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  const push = (kind: TokenKind, end: number): void => {
    tokens.push({ kind, text: sql.slice(index, end), start: index, end });
    index = end;
  };
  while (index < sql.length) {
    const char = sql[index] ?? '';
    const rest = sql.slice(index);
    if (/\s/.test(char)) {
      index++;
    } else if (rest.startsWith('--')) {
      const end = sql.indexOf('\n', index);
      index = end === -1 ? sql.length : end;
    } else if (rest.startsWith('/*')) {
      const end = sql.indexOf('*/', index + 2);
      if (end === -1) throw new Unsupported('a comment is not closed');
      index = end + 2;
    } else if (char === "'") {
      let end = index + 1;
      while (end < sql.length && sql[end] !== "'") end += sql[end] === '\\' ? 2 : 1;
      if (end >= sql.length) throw new Unsupported('a text is not closed');
      push('string', end + 1);
    } else if (char === '`') {
      const end = sql.indexOf('`', index + 1);
      if (end === -1) throw new Unsupported('a name is not closed');
      push('quoted', end + 1);
    } else if (rest.startsWith('${')) {
      const end = sql.indexOf('}', index);
      if (end === -1) throw new Unsupported('a variable is not closed');
      push('variable', end + 1);
    } else if (/\d/.test(char)) {
      NUMBER.lastIndex = index;
      NUMBER.exec(sql);
      push('number', NUMBER.lastIndex);
    } else if (/[A-Za-z_$]/.test(char)) {
      WORD.lastIndex = index;
      WORD.exec(sql);
      push('word', WORD.lastIndex);
    } else {
      const symbol = SYMBOLS.find((candidate) => rest.startsWith(candidate));
      if (symbol === undefined) throw new Unsupported(`"${char}" is not understood`);
      push('symbol', index + symbol.length);
    }
  }
  return tokens;
}

/** A statement read as tokens, with the helpers to read its parts. */
class Statement {
  readonly tokens: Token[];
  /** Depth of each token in the parentheses and brackets. */
  readonly depths: number[];

  constructor(private readonly sql: string) {
    this.tokens = tokenize(sql);
    this.depths = [];
    let depth = 0;
    for (const token of this.tokens) {
      if (token.text === ')' || token.text === ']') depth--;
      if (depth < 0) throw new Unsupported('a parenthesis is not opened');
      this.depths.push(depth);
      if (token.text === '(' || token.text === '[') depth++;
    }
    if (depth !== 0) throw new Unsupported('a parenthesis is not closed');
  }

  token(index: number): Token | undefined {
    return this.tokens[index];
  }

  isWord(index: number, word: string): boolean {
    const token = this.tokens[index];
    return token?.kind === 'word' && token.text.toUpperCase() === word;
  }

  /** The text of a range, with its spaces collapsed outside of the texts and the names. */
  text({ from, to }: Range): string {
    const first = this.tokens[from];
    const last = this.tokens[to - 1];
    if (first === undefined || last === undefined || to <= from) return '';
    return this.sql
      .slice(first.start, last.end)
      .replace(/('(?:[^'\\]|\\.)*'|`[^`]*`)|\s+/g, (match, literal: string | undefined) => literal ?? ' ');
  }

  /** The text of a range without any space, to compare expressions written differently. */
  compact(range: Range): string {
    return this.tokens
      .slice(range.from, range.to)
      .map((token) => token.text)
      .join('');
  }

  /** Splits a range at the tokens of its first level that match. */
  split(range: Range, isSeparator: (index: number) => boolean): Range[] {
    const base = this.depths[range.from] ?? 0;
    const parts: Range[] = [];
    let from = range.from;
    for (let index = range.from; index < range.to; index++) {
      if (this.depths[index] === base && isSeparator(index)) {
        parts.push({ from, to: index });
        from = index + 1;
      }
    }
    parts.push({ from, to: range.to });
    return parts;
  }

  /** The index of the parenthesis closing the one at `open`. */
  closing(open: number): number {
    const depth = this.depths[open] ?? 0;
    for (let index = open + 1; index < this.tokens.length; index++) {
      if (this.tokens[index]?.text === ')' && this.depths[index] === depth) return index;
    }
    return -1;
  }

  /** Removes the parentheses around a whole range. */
  unwrap(range: Range): Range {
    let current = range;
    while (this.tokens[current.from]?.text === '(' && this.closing(current.from) === current.to - 1) {
      current = { from: current.from + 1, to: current.to - 1 };
    }
    return current;
  }

  /** The arguments of the call of `name` that is the whole range, or undefined when the range is something else. */
  callArguments(range: Range, name: string): Range[] | undefined {
    const open = range.from + 1;
    if (!this.isWord(range.from, name.toUpperCase()) || this.tokens[open]?.text !== '(') return undefined;
    if (this.closing(open) !== range.to - 1) return undefined;
    if (open + 1 === range.to - 1) return [];
    return this.split({ from: open + 1, to: range.to - 1 }, (index) => this.tokens[index]?.text === ',');
  }
}

function unescapeText(text: string): string {
  return text.slice(1, -1).replace(/\\(.)|''/gs, (_match, escaped: string | undefined) => escaped ?? "'");
}

function unquoteName(text: string): string {
  return text.startsWith('`') ? text.slice(1, -1) : text;
}

/** The value of a filter written as a text, a number or a variable, as the builder holds it. */
function readValue(statement: Statement, range: Range): string {
  const tokens = statement.tokens.slice(range.from, range.to);
  const [first, second] = tokens;
  if (tokens.length === 1 && first?.kind === 'string') {
    const value = unescapeText(first.text);
    if (VARIABLE_IN_TEXT.test(value)) throw new Unsupported(`the text ${first.text} would be read as a variable`);
    return value;
  }
  if (tokens.length === 1 && first?.kind === 'number') return first.text;
  if (tokens.length === 2 && first?.text === '-' && second?.kind === 'number') return `-${second.text}`;
  if (tokens.length === 1 && first?.kind === 'variable') {
    const name = /^\$\{([A-Za-z_]\w*)(?::[^}]*)?\}$/.exec(first.text)?.[1];
    if (name !== undefined) return `$${name}`;
  }
  if (tokens.length === 1 && first?.kind === 'word' && /^\$[A-Za-z_]\w*$/.test(first.text)) {
    if (!first.text.startsWith('$__')) return first.text;
  }
  throw new Unsupported(`the value ${statement.text(range)} is not a text, a number or a variable`);
}

function readList(statement: Statement, range: Range): string[] {
  const inner = statement.unwrap(range);
  if (inner.from === range.from) throw new Unsupported(`expected a list of values: ${statement.text(range)}`);
  return statement
    .split(inner, (index) => statement.token(index)?.text === ',')
    .map((item) => {
      const value = readValue(statement, item);
      // The builder separates the values with commas.
      if (value.includes(',')) throw new Unsupported(`the value "${value}" holds a comma`);
      return value;
    });
}

// The text a pattern of ILIKE looks for anywhere, as `contains` writes it.
function readContains(statement: Statement, range: Range): string {
  const [token] = statement.tokens.slice(range.from, range.to);
  if (range.to - range.from !== 1 || token?.kind !== 'string') {
    throw new Unsupported(`the pattern ${statement.text(range)} is not a text`);
  }
  const pattern = unescapeText(token.text);
  if (!pattern.startsWith('%') || !pattern.endsWith('%') || pattern.length < 2) {
    throw new Unsupported(`the pattern ${token.text} does not look for a text anywhere`);
  }
  let text = '';
  const inner = pattern.slice(1, -1);
  for (let index = 0; index < inner.length; index++) {
    const char = inner[index] ?? '';
    if (char === '\\') {
      text += inner[index + 1] ?? '';
      index++;
    } else if (char === '%' || char === '_') {
      throw new Unsupported(`the pattern ${token.text} has a wildcard in the middle`);
    } else {
      text += char;
    }
  }
  if (VARIABLE_IN_TEXT.test(text)) throw new Unsupported(`the text ${token.text} would be read as a variable`);
  return text;
}

const COMPARISONS: Record<string, FilterOperator> = {
  '=': '=',
  '==': '=',
  '!=': '!=',
  '<>': '!=',
  '<': '<',
  '<=': '<=',
  '>': '>',
  '>=': '>=',
};

interface Condition {
  filter?: QueryBuilderFilter;
  /** The column of `$__timeFilter(column)`. */
  timeColumn?: string;
}

function readCondition(statement: Statement, whole: Range): Condition {
  const range = statement.unwrap(whole);
  const text = statement.text(range);
  for (let index = range.from; index < range.to; index++) {
    if (statement.depths[index] !== statement.depths[range.from]) continue;
    if (statement.isWord(index, 'OR')) throw new Unsupported(`conditions are joined with OR: ${text}`);
    for (const word of ['BETWEEN', 'IS', 'LIKE', 'GLOBAL']) {
      if (statement.isWord(index, word)) throw new Unsupported(`the builder does not write ${word}: ${text}`);
    }
  }
  if (statement.isWord(range.from, 'NOT')) {
    const negated = statement.callArguments({ from: range.from + 1, to: range.to }, 'match');
    const [column, pattern] = negated ?? [];
    if (negated?.length !== 2 || !column || !pattern) throw new Unsupported(`the builder does not write NOT: ${text}`);
    return {
      filter: { column: statement.text(column), operator: 'not matches', value: readValue(statement, pattern) },
    };
  }

  // The condition on a variable, skipped when all of its values are selected, is the one the builder writes.
  const conditional = statement.callArguments(range, '$__conditionalAll');
  if (conditional !== undefined) {
    const [condition, variable] = conditional;
    const filter = condition && readCondition(statement, condition).filter;
    const name = variable && readValue(statement, variable);
    if (conditional.length !== 2 || filter?.operator !== '=' || filter.value !== name) {
      throw new Unsupported(`the builder does not write ${text}`);
    }
    return { filter };
  }
  const timeFilter = statement.callArguments(range, '$__timeFilter');
  if (timeFilter?.length === 1 && timeFilter[0]) return { timeColumn: statement.text(timeFilter[0]) };
  const regex = statement.callArguments(range, 'match');
  if (regex?.length === 2 && regex[0] && regex[1]) {
    return { filter: { column: statement.text(regex[0]), operator: 'matches', value: readValue(statement, regex[1]) } };
  }

  // The first operator of the first level splits the column from the value.
  const depth = statement.depths[range.from];
  for (let index = range.from + 1; index < range.to; index++) {
    if (statement.depths[index] !== depth) continue;
    const token = statement.token(index);
    const column = statement.text({ from: range.from, to: index });
    const isNot = statement.isWord(index, 'NOT');
    const operatorIndex = isNot ? index + 1 : index;
    const value: Range = { from: operatorIndex + 1, to: range.to };
    if (statement.isWord(operatorIndex, 'IN')) {
      const values = readList(statement, value);
      // The builder writes a variable compared with `=` as the list of its values.
      if (values.length === 1 && values[0]?.startsWith('$')) {
        return { filter: { column, operator: isNot ? '!=' : '=', value: values[0] } };
      }
      return { filter: { column, operator: isNot ? 'not in' : 'in', value: values.join(', ') } };
    }
    if (statement.isWord(operatorIndex, 'ILIKE')) {
      return {
        filter: { column, operator: isNot ? 'not contains' : 'contains', value: readContains(statement, value) },
      };
    }
    if (isNot) throw new Unsupported(`the builder does not write NOT: ${text}`);
    const operator = token?.kind === 'symbol' ? COMPARISONS[token.text] : undefined;
    if (operator !== undefined) {
      return { filter: { column, operator, value: readValue(statement, { from: index + 1, to: range.to }) } };
    }
  }
  if (/\$__/.test(text)) throw new Unsupported(`the builder does not write ${text}`);
  throw new Unsupported(`the condition ${text} is not a comparison of a column with a value`);
}

interface ParsedWhere {
  timeColumn?: string;
  filters: QueryBuilderFilter[];
}

function readWhere(statement: Statement, range: Range | undefined): ParsedWhere {
  const parsed: ParsedWhere = { filters: [] };
  if (range === undefined) return parsed;
  for (const part of statement.split(range, (index) => statement.isWord(index, 'AND'))) {
    const condition = readCondition(statement, part);
    if (condition.timeColumn !== undefined) {
      if (parsed.timeColumn !== undefined && parsed.timeColumn !== condition.timeColumn) {
        throw new Unsupported('the rows are filtered on the time range of two columns');
      }
      parsed.timeColumn = condition.timeColumn;
    }
    if (condition.filter) parsed.filters.push(condition.filter);
  }
  return parsed;
}

interface SelectItem {
  /** The column, with its alias. */
  range: Range;
  expression: Range;
  /** The name given with AS, unquoted. */
  alias?: string;
}

function readSelect(statement: Statement, range: Range): SelectItem[] {
  return statement
    .split(range, (index) => statement.token(index)?.text === ',')
    .map((item) => {
      const parts = statement.split(item, (index) => statement.isWord(index, 'AS'));
      if (parts.length === 1 && parts[0]) return { range: item, expression: parts[0] };
      const [expression, alias] = parts;
      const name = alias && statement.tokens.slice(alias.from, alias.to);
      if (parts.length !== 2 || !expression || !name || name.length !== 1 || !name[0]) {
        throw new Unsupported(`the column ${statement.text(item)} is not understood`);
      }
      return { range: item, expression, alias: unquoteName(name[0].text) };
    });
}

/** The clauses of a statement, as ranges of tokens. */
type Clauses = Partial<Record<Clause, Range>>;

function readClauses(statement: Statement): Clauses {
  const { tokens, depths } = statement;
  for (let index = 0; index < tokens.length; index++) {
    if (statement.isWord(index, 'SELECT') && index > 0) throw new Unsupported('it reads a subquery');
  }
  if (!statement.isWord(0, 'SELECT')) throw new Unsupported('it does not start with SELECT');
  const starts: Array<{ clause: Clause; index: number; body: number }> = [];
  for (let index = 0; index < tokens.length; index++) {
    if (depths[index] !== 0 || tokens[index]?.kind !== 'word') continue;
    const word = tokens[index]?.text.toUpperCase() ?? '';
    // A function named like a keyword, e.g. array(...).
    if (tokens[index + 1]?.text === '(') continue;
    const unsupported = UNSUPPORTED_CLAUSES[word];
    if (unsupported !== undefined) throw new Unsupported(`the builder does not write ${unsupported}`);
    if (word === 'GROUP' || word === 'ORDER') {
      if (!statement.isWord(index + 1, 'BY')) continue;
      starts.push({ clause: word, index, body: index + 2 });
    } else if ((CLAUSES as readonly string[]).includes(word)) {
      starts.push({ clause: word as Clause, index, body: index + 1 });
    }
  }
  const end = tokens.at(-1)?.text === ';' ? tokens.length - 1 : tokens.length;
  const clauses: Clauses = {};
  starts.forEach((start, position) => {
    if (clauses[start.clause] !== undefined) throw new Unsupported(`it has two ${start.clause} clauses`);
    const to = starts[position + 1]?.index ?? end;
    if (to <= start.body) throw new Unsupported(`its ${start.clause} clause is empty`);
    clauses[start.clause] = { from: start.body, to };
  });
  const order = starts.map((start) => start.clause);
  if (order.join() !== CLAUSES.filter((clause) => order.includes(clause)).join()) {
    throw new Unsupported('its clauses are not in the usual order');
  }
  return clauses;
}

function readTable(statement: Statement, range: Range | undefined): string {
  if (range === undefined) throw new Unsupported('it reads no table');
  const table = statement.text(range);
  if (range.to - range.from !== 1 || !isTableName(table)) {
    throw new Unsupported(`the builder reads a single table, named "table" or "database.table": ${table}`);
  }
  return table;
}

function readLimit(statement: Statement, range: Range | undefined): number | undefined {
  if (range === undefined) return undefined;
  const [token] = statement.tokens.slice(range.from, range.to);
  const limit = Number(token?.text);
  if (range.to - range.from !== 1 || token?.kind !== 'number' || !Number.isInteger(limit) || limit <= 0) {
    throw new Unsupported(`the limit ${statement.text(range)} is not a number of rows`);
  }
  return limit;
}

/** The items of ORDER BY, with their direction. */
function readOrder(
  statement: Statement,
  range: Range | undefined,
): Array<{ expression: string; isDescending: boolean }> {
  if (range === undefined) return [];
  return statement
    .split(range, (index) => statement.token(index)?.text === ',')
    .map((item) => {
      const last = item.to - 1;
      const direction = statement.isWord(last, 'DESC') || statement.isWord(last, 'ASC') ? last : item.to;
      return {
        expression: unquoteName(statement.compact({ from: item.from, to: direction })),
        isDescending: statement.isWord(last, 'DESC'),
      };
    });
}

// Functions whose result scales with their column: `quantile(0.95)(Duration) / 1e6` is `quantile(0.95)(Duration / 1e6)`.
const SCALABLE_FUNCTIONS = new Set<AggregationFunction>(['sum', 'avg', 'min', 'max', 'p50', 'p90', 'p95', 'p99']);

function readAggregation(statement: Statement, range: Range, isTable: boolean): QueryBuilderAggregation | undefined {
  const operator = statement.token(range.to - 2);
  const factor = statement.token(range.to - 1);
  const isScaled =
    range.to - range.from > 2 &&
    statement.depths[range.to - 2] === statement.depths[range.from] &&
    (operator?.text === '/' || operator?.text === '*') &&
    factor?.kind === 'number';
  if (isScaled) {
    const scaled = readAggregation(statement, { from: range.from, to: range.to - 2 }, isTable);
    if (scaled?.column === undefined || !SCALABLE_FUNCTIONS.has(scaled.function)) return undefined;
    return { ...scaled, column: `${scaled.column} ${operator.text} ${factor.text}` };
  }
  const compact = statement.compact(range);
  if (/^count\(\)$/i.test(compact)) return { function: 'count' };
  if (/^count\(\)\/\$__interval_s$/i.test(compact)) {
    if (isTable) throw new Unsupported('a rate per interval is computed without intervals');
    return { function: 'rate' };
  }
  if (compact.toLowerCase() === TABLE_RATE.toLowerCase()) {
    if (!isTable) throw new Unsupported('a rate over the time range is computed for each interval');
    return { function: 'rate' };
  }
  const name = statement.token(range.from)?.text ?? '';
  const simple = SIMPLE_FUNCTIONS[name.toLowerCase()];
  const args = statement.callArguments(range, name);
  if (simple !== undefined && args?.length === 1 && args[0]) {
    return { function: simple, column: statement.text(args[0]) };
  }
  // quantile(0.95)(column)
  if (statement.isWord(range.from, 'QUANTILE') && statement.token(range.from + 1)?.text === '(') {
    const level = statement.closing(range.from + 1);
    const quantile = QUANTILE_FUNCTIONS[statement.compact({ from: range.from + 2, to: level })];
    const open = level + 1;
    if (quantile !== undefined && statement.token(open)?.text === '(' && statement.closing(open) === range.to - 1) {
      return { function: quantile, column: statement.text({ from: open + 1, to: range.to - 1 }) };
    }
  }
  return undefined;
}

function readTimeSeries(statement: Statement, clauses: Clauses, where: ParsedWhere): ClickHouseQueryBuilderSpec {
  const items = readSelect(statement, clauses.SELECT ?? { from: 0, to: 0 });
  const timeItems = items.filter((item) => statement.callArguments(item.expression, '$__timeInterval')?.length === 1);
  if (timeItems.length > 1) throw new Unsupported('it has two time columns');
  const [timeItem] = timeItems;
  const isTable = timeItem === undefined;
  const timeArgs = timeItem && statement.callArguments(timeItem.expression, '$__timeInterval');
  const intervalColumn = timeArgs?.[0] && statement.text(timeArgs[0]);
  if (intervalColumn !== undefined && intervalColumn !== where.timeColumn) {
    throw new Unsupported(`the intervals of ${intervalColumn} need $__timeFilter(${intervalColumn})`);
  }

  const aggregations: Array<{ aggregation: QueryBuilderAggregation; names: string[] }> = [];
  const groups: Array<{ expression: string; names: string[] }> = [];
  for (const item of items) {
    if (item === timeItem) continue;
    const text = statement.text(item.expression);
    if (text === '*') throw new Unsupported('the builder does not write SELECT *');
    const names = [statement.compact(item.expression), ...(item.alias === undefined ? [] : [item.alias])];
    const aggregation = readAggregation(statement, item.expression, isTable);
    if (aggregation === undefined) {
      groups.push({ expression: text, names });
    } else {
      // A value named as the builder names it by default needs no name of its own.
      if (item.alias !== undefined && item.alias !== defaultAlias(aggregation)) aggregation.alias = item.alias;
      aggregations.push({ aggregation, names });
    }
  }
  if (aggregations.length === 0) throw new Unsupported('the builder computes values, such as count() or avg(column)');

  // Every group is in GROUP BY, and GROUP BY only has the groups and the intervals.
  const timeNames = timeItem ? [statement.compact(timeItem.expression), timeItem.alias ?? ''] : [];
  const grouped = clauses.GROUP
    ? statement
        .split(clauses.GROUP, (index) => statement.token(index)?.text === ',')
        .map((range) => unquoteName(statement.compact(range)))
    : [];
  for (const name of grouped) {
    if (!timeNames.includes(name) && !groups.some((group) => group.names.includes(name))) {
      throw new Unsupported(`it groups by ${name}, which it does not return`);
    }
  }
  for (const group of groups) {
    if (!group.names.some((name) => grouped.includes(name))) {
      throw new Unsupported(`${group.expression} is neither a value nor a group`);
    }
  }
  if (timeItem && !timeNames.some((name) => name !== '' && grouped.includes(name))) {
    throw new Unsupported('the rows are not grouped by interval');
  }

  // A time series is sorted by time, and a table by its first value, the highest first.
  const order = readOrder(statement, clauses.ORDER);
  if (order.length > 1) throw new Unsupported('the rows are sorted on several columns');
  const [sort] = order;
  if (sort && !isTable && (!timeNames.includes(sort.expression) || sort.isDescending)) {
    throw new Unsupported('the builder sorts a time series by time');
  }
  if (sort && isTable) {
    const sorted = aggregations.findIndex((entry) => entry.names.includes(sort.expression));
    if (sorted === -1 || !sort.isDescending) {
      throw new Unsupported('the builder sorts a table by one of its values, the highest first');
    }
    // The value the table is sorted by comes first.
    aggregations.unshift(...aggregations.splice(sorted, 1));
  }
  const limit = readLimit(statement, clauses.LIMIT);
  if (limit !== undefined && !isTable) throw new Unsupported('the builder does not limit the rows of a time series');

  return {
    table: readTable(statement, clauses.FROM),
    ...(where.timeColumn !== undefined && { timeColumn: where.timeColumn }),
    ...(where.filters.length > 0 && { filters: where.filters }),
    ...(isTable && { format: 'table' as const }),
    aggregations: aggregations.map((entry) => entry.aggregation),
    ...(groups.length > 0 && { groupBy: groups.map((group) => group.expression) }),
    ...(limit !== undefined && { limit }),
  };
}

function readLogs(statement: Statement, clauses: Clauses, where: ParsedWhere): ClickHouseQueryBuilderSpec {
  if (clauses.GROUP) throw new Unsupported('the builder does not group logs');
  const time = where.timeColumn;
  const columns: string[] = [];
  let hasWildcard = false;
  for (const item of readSelect(statement, clauses.SELECT ?? { from: 0, to: 0 })) {
    const text = statement.text(item.expression);
    // The builder names the time of the logs "timestamp".
    if (item.alias?.toLowerCase() === 'timestamp' && text === time) continue;
    if (text === '*' && item.alias === undefined) hasWildcard = true;
    else columns.push(statement.text(item.range));
  }
  if (hasWildcard && columns.length > 0) throw new Unsupported('the builder does not write * with other columns');

  const order = readOrder(statement, clauses.ORDER);
  const [sort] = order;
  if (order.length > 1 || (sort && (sort.expression !== time || !sort.isDescending))) {
    throw new Unsupported('the builder sorts the logs by time, the most recent first');
  }
  const limit = readLimit(statement, clauses.LIMIT);
  return {
    table: readTable(statement, clauses.FROM),
    ...(time !== undefined && { timeColumn: time }),
    ...(where.filters.length > 0 && { filters: where.filters }),
    ...(columns.length > 0 && { columns }),
    ...(limit !== undefined && limit !== DEFAULT_LOG_LIMIT && { limit }),
  };
}

function readTraces(statement: Statement, clauses: Clauses, where: ParsedWhere): ClickHouseQueryBuilderSpec {
  if (clauses.GROUP || clauses.ORDER || clauses.LIMIT) {
    throw new Unsupported('a trace search of the builder only returns the TraceId and the Timestamp of the spans');
  }
  const items = readSelect(statement, clauses.SELECT ?? { from: 0, to: 0 });
  const [traceId, timestamp] = items;
  const time = timestamp && statement.text(timestamp.expression);
  const isTimestamp =
    timestamp !== undefined &&
    (timestamp.alias === 'Timestamp' || (timestamp.alias === undefined && time === 'Timestamp'));
  const isTraceId =
    traceId !== undefined && traceId.alias === undefined && statement.text(traceId.expression) === 'TraceId';
  if (items.length !== 2 || !isTraceId || !isTimestamp || time === undefined) {
    throw new Unsupported('a trace search of the builder returns the TraceId and the Timestamp of the spans');
  }
  // The builder filters the spans on the time range of their time.
  if (where.timeColumn !== time) throw new Unsupported(`the spans are not filtered with $__timeFilter(${time})`);
  return {
    table: readTable(statement, clauses.FROM),
    timeColumn: time,
    ...(where.filters.length > 0 && { filters: where.filters }),
  };
}

// The words of a statement, with the spaces and the case of the keywords left out, to compare two statements.
function signature(statement: Statement): string {
  return statement.tokens.map((token) => (token.kind === 'word' ? token.text.toUpperCase() : token.text)).join(' ');
}

function readProfiles(statement: Statement, clauses: Clauses, where: ParsedWhere): ClickHouseQueryBuilderSpec {
  const builder: ClickHouseQueryBuilderSpec = {
    table: readTable(statement, clauses.FROM),
    ...(where.timeColumn !== undefined && { timeColumn: where.timeColumn }),
    ...(where.filters.length > 0 && { filters: where.filters }),
  };
  // The builder reads the samples of the OpenTelemetry profiles in a single way.
  if (signature(new Statement(buildQuery('profiles', builder))) !== signature(statement)) {
    throw new Unsupported('the builder reads the samples of the profiles in a single way');
  }
  return builder;
}

/**
 * parseQuery reads a statement written as SQL into the state of the builder, when the builder can write a statement
 * with the same table, conditions, values and groups. The one it writes may differ in its spaces, in the names and
 * the order of its columns, and in the clauses the builder always writes: the sorting of the rows, and the limit of
 * the logs. Otherwise, it tells why.
 */
export function parseQuery(kind: QueryBuilderKind, sql: string): ParsedQuery {
  try {
    const statement = new Statement(stripFormat(sql));
    if (statement.tokens.length === 0) return { reason: 'the query is empty' };
    const clauses = readClauses(statement);
    const where = readWhere(statement, clauses.WHERE);
    switch (kind) {
      case 'logs':
        return { builder: readLogs(statement, clauses, where) };
      case 'traces':
        return { builder: readTraces(statement, clauses, where) };
      case 'profiles':
        return { builder: readProfiles(statement, clauses, where) };
      default:
        return { builder: readTimeSeries(statement, clauses, where) };
    }
  } catch (error) {
    if (error instanceof Unsupported) return { reason: error.message };
    throw error;
  }
}

/** isSameStatement reports whether two statements only differ by their spaces and the case of their keywords. */
export function isSameStatement(a: string, b: string): boolean {
  try {
    return signature(new Statement(a)) === signature(new Statement(b));
  } catch {
    return a.trim() === b.trim();
  }
}

// Calls computing a value from the rows, e.g. `countIf(...)` or `quantile(0.9)(...)`: their columns are values.
const AGGREGATE_CALL = /^(?:count|sum|avg|min|max|uniq|quantile|median|any|arg|group|stddev|var)\w*\s*\(/i;

/**
 * resultLabels returns the names of the label columns a time series query returns: its columns that are neither its
 * time nor a value computed from the rows. It returns none when the statement can not be read.
 */
export function resultLabels(sql: string): string[] {
  try {
    const statement = new Statement(stripFormat(sql));
    const clauses = readClauses(statement);
    if (!clauses.SELECT) return [];
    const labels: string[] = [];
    for (const item of readSelect(statement, clauses.SELECT)) {
      const text = statement.text(item.expression);
      const name = item.alias ?? unquoteName(text);
      const isTime = statement.callArguments(item.expression, '$__timeInterval') !== undefined || name === 'time';
      if (isTime || text === '*' || AGGREGATE_CALL.test(text) || /^\d/.test(text)) continue;
      if (!labels.includes(name)) labels.push(name);
    }
    return labels;
  } catch {
    return [];
  }
}

// Words written in upper case by formatSql, unless they name a function, e.g. `any(x)`.
const FORMAT_KEYWORDS = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'PREWHERE',
  'GROUP',
  'ORDER',
  'BY',
  'LIMIT',
  'OFFSET',
  'HAVING',
  'SETTINGS',
  'AND',
  'OR',
  'NOT',
  'IN',
  'AS',
  'ON',
  'USING',
  'JOIN',
  'LEFT',
  'RIGHT',
  'INNER',
  'OUTER',
  'FULL',
  'CROSS',
  'ARRAY',
  'GLOBAL',
  'DISTINCT',
  'DESC',
  'ASC',
  'UNION',
  'ALL',
  'WITH',
  'ILIKE',
  'LIKE',
  'BETWEEN',
  'IS',
  'NULL',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'INTERVAL',
  'FORMAT',
  'FINAL',
  'SAMPLE',
]);
// Clauses starting a line, and the words starting a join.
const FORMAT_CLAUSES = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'PREWHERE',
  'HAVING',
  'LIMIT',
  'SETTINGS',
  'UNION',
  'WITH',
  'FORMAT',
]);
const JOIN_WORDS = new Set([
  'LEFT',
  'RIGHT',
  'INNER',
  'FULL',
  'CROSS',
  'ARRAY',
  'GLOBAL',
  'ANY',
  'ALL',
  'ASOF',
  'SEMI',
  'ANTI',
  'OUTER',
  'JOIN',
]);
const CONDITION_CLAUSES = new Set(['WHERE', 'PREWHERE', 'HAVING']);

/**
 * formatSql lays a statement out as the builder writes it: a line per clause, a line per column when it selects
 * several, and a line per condition. Its macros, variables, texts and comments are kept as they are, and the
 * keywords are written in upper case. A statement that can not be read is returned as it is.
 */
export function formatSql(sql: string): string {
  let statement: Statement;
  try {
    statement = new Statement(sql);
  } catch {
    return sql;
  }
  const { tokens, depths } = statement;
  const word = (index: number): string => {
    const token = tokens[index];
    return token?.kind === 'word' ? token.text.toUpperCase() : '';
  };
  // Whether the clause starting at a token is followed, at its level, by a comma: its columns get a line each.
  const hasSeveralItems = (from: number): boolean => {
    for (let index = from + 1; index < tokens.length; index++) {
      if (depths[index] !== depths[from]) continue;
      if (tokens[index]?.text === ',') return true;
      if (FORMAT_CLAUSES.has(word(index)) || word(index) === 'GROUP' || word(index) === 'ORDER') return false;
    }
    return false;
  };
  // The clause a token is in, by level of parentheses.
  const clauses: string[] = [];
  const multiline: boolean[] = [];
  let isBetween = false;
  let text = '';
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const previous = tokens[index - 1];
    if (token === undefined) continue;
    const depth = depths[index] ?? 0;
    const current = word(index);
    // A function call has no space before its parenthesis, unlike `IN (...)` or `FROM (...)`.
    const next = tokens[index + 1];
    const isCall = next?.text === '(' && next.start === token.end;
    const startsJoin = JOIN_WORDS.has(current) && !JOIN_WORDS.has(word(index - 1)) && !isCall;
    const isClause =
      !isCall &&
      (FORMAT_CLAUSES.has(current) ||
        ((current === 'GROUP' || current === 'ORDER') && word(index + 1) === 'BY') ||
        startsJoin);
    const gap = previous === undefined ? '' : sql.slice(previous.end, token.start);
    const clause = clauses[depth] ?? '';
    // Only the top level of a statement, and of each subquery, is laid out.
    const isSubquery = depth > 0 && clauses[depth] !== undefined;
    const isLaidOut = depth === 0 || isSubquery;
    const indent = '  '.repeat(depth);

    if (/--|\/\*/.test(gap)) {
      text += gap;
    } else if (isLaidOut && isClause && previous !== undefined && previous.text !== '(') {
      text += `\n${indent}`;
    } else if (isLaidOut && CONDITION_CLAUSES.has(clause) && (current === 'AND' || current === 'OR') && !isBetween) {
      text += `\n${indent}  `;
    } else if (isLaidOut && multiline[depth] && clause === 'SELECT' && previous?.text === ',') {
      text += `\n${indent}  `;
    } else if (
      isLaidOut &&
      multiline[depth] &&
      clause === 'SELECT' &&
      (word(index - 1) === 'SELECT' || word(index - 1) === 'DISTINCT')
    ) {
      text += `\n${indent}  `;
    } else if (gap !== '') {
      text += ' ';
    }

    if (current === 'AND' && isBetween) isBetween = false;
    if (current === 'BETWEEN') isBetween = true;
    if (isClause && !startsJoin) {
      clauses[depth] = current;
      multiline[depth] = current === 'SELECT' && hasSeveralItems(index);
      if (current === 'SELECT') clauses.length = depth + 1;
    } else if (startsJoin) {
      clauses[depth] = 'JOIN';
    }
    text += current !== '' && FORMAT_KEYWORDS.has(current) && !isCall ? current : token.text;
    // What is inside new parentheses is not in the clause of the ones closed before.
    if (token.text === '(') {
      clauses.length = Math.min(clauses.length, depth + 1);
      multiline.length = Math.min(multiline.length, depth + 1);
    }
  }
  // The comments before the first word and after the last one are kept too.
  const head = sql.slice(0, tokens[0]?.start ?? 0);
  const tail = sql.slice(tokens.at(-1)?.end ?? sql.length);
  return `${/--|\/\*/.test(head) ? head : ''}${text}${/--|\/\*/.test(tail) ? tail.trimEnd() : ''}`;
}
