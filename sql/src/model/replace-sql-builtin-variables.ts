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

export type SQLTimeFormat = 'iso8601' | 'unix' | 'unix_ms';

const TIME_FILTER = '$__timeFilter(';

// The position of the parenthesis closing the one opened before start, or -1. Parentheses in quotes do not count.
function findClosingParenthesis(query: string, start: number): number {
  let depth = 1;
  let quote = '';
  for (let i = start; i < query.length; i++) {
    const char = query[i];
    if (quote) {
      if (char === quote) {
        quote = '';
      }
    } else if (char === "'" || char === '"' || char === '`') {
      quote = char;
    } else if (char === '(') {
      depth++;
    } else if (char === ')' && --depth === 0) {
      return i;
    }
  }
  return -1;
}

// Replaces every $__timeFilter(expression) with "expression BETWEEN from AND to"
function replaceTimeFilters(query: string, timeFrom: string, timeTo: string): string {
  let result = '';
  let copied = 0;
  for (let at = query.indexOf(TIME_FILTER); at !== -1; at = query.indexOf(TIME_FILTER, at + 1)) {
    const start = at + TIME_FILTER.length;
    const end = findClosingParenthesis(query, start);
    const expression = query.slice(start, end).trim();
    if (end === -1 || !expression) {
      continue;
    }
    result += `${query.slice(copied, at)}${expression} BETWEEN ${timeFrom} AND ${timeTo}`;
    copied = end + 1;
    at = end;
  }
  return result + query.slice(copied);
}

function formatTime(time: Date, format: SQLTimeFormat): string {
  switch (format) {
    case 'unix':
      return Math.floor(time.getTime() / 1000).toString();
    case 'unix_ms':
      return time.getTime().toString();
    default:
      return `'${time.toISOString()}'`;
  }
}

/**
 * Replace SQL builtin variable placeholders in a SQL query
 *
 * @param query The SQL query that contains variable placeholders
 * @param timeRange The absolute time range for the query
 * @param intervalMs The interval between data points in milliseconds
 * @param timeFormat How the time column stores its values, and therefore how to write the time range
 *
 * @returns SQL query with variable placeholders replaced by their values
 */
export function replaceSQLBuiltinVariables(
  query: string,
  timeRange: AbsoluteTimeRange,
  intervalMs: number,
  timeFormat: SQLTimeFormat = 'iso8601',
): string {
  const timeFrom = formatTime(timeRange.start, timeFormat);
  const timeTo = formatTime(timeRange.end, timeFormat);
  const intervalSeconds = Math.floor(intervalMs / 1000).toString();

  const replaced = query
    .replace(/\$__timeFrom\b|\$\{__timeFrom\}/g, timeFrom)
    .replace(/\$__timeTo\b|\$\{__timeTo\}/g, timeTo)
    .replace(/\$__interval\b|\$\{__interval\}/g, intervalSeconds)
    .replace(/\$__interval_ms\b|\$\{__interval_ms\}/g, intervalMs.toString());
  return replaceTimeFilters(replaced, timeFrom, timeTo);
}
