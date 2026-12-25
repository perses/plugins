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

import type { InfluxDBQueryLanguage } from '../queries/influxdb-time-series-query/influxdb-time-series-query-types';

const TIME_FILTER = '$__timeFilter(';

// The position of the parenthesis closing the one opened before start, or -1. Parentheses in quotes do not count.
function findClosingParenthesis(query: string, start: number): number {
  let depth = 1;
  let quote = '';
  for (let i = start; i < query.length; i++) {
    const char = query[i];
    if (quote) {
      if (char === quote) quote = '';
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

function replaceTimeFilters(query: string, from: string, to: string): string {
  let result = '';
  let copied = 0;
  for (let at = query.indexOf(TIME_FILTER); at !== -1; at = query.indexOf(TIME_FILTER, at + 1)) {
    const start = at + TIME_FILTER.length;
    const end = findClosingParenthesis(query, start);
    const expression = query.slice(start, end).trim();
    if (end === -1 || !expression) continue;
    result += `${query.slice(copied, at)}${expression} >= ${from} AND ${expression} <= ${to}`;
    copied = end + 1;
    at = end;
  }
  return result + query.slice(copied);
}

/** Format a duration as a literal understood by InfluxQL, SQL intervals and Flux. */
export function formatDuration(ms: number): string {
  return ms % 1000 === 0 ? `${ms / 1000}s` : `${ms}ms`;
}

/**
 * Replace the builtin macros of a query.
 *
 *   $__timeFrom, $__timeTo   bounds of the time range: quoted strings in InfluxQL and SQL, bare times in Flux
 *   $__timeFilter(expr)      expr >= from AND expr <= to (InfluxQL and SQL only)
 *   $__interval              suggested interval as a duration, e.g. 30s
 *   $__interval_ms           suggested interval in milliseconds
 *
 * `${__name}` is accepted as well as `$__name`.
 */
export function replaceInfluxDBBuiltinVariables(
  query: string,
  timeRange: AbsoluteTimeRange,
  intervalMs: number,
  language: InfluxDBQueryLanguage,
): string {
  const quote = language === 'flux' ? '' : "'";
  const from = `${quote}${timeRange.start.toISOString()}${quote}`;
  const to = `${quote}${timeRange.end.toISOString()}${quote}`;

  const result = query
    .replace(/\$(?:__timeFrom\b|\{__timeFrom\})/g, from)
    .replace(/\$(?:__timeTo\b|\{__timeTo\})/g, to)
    .replace(/\$(?:__interval_ms\b|\{__interval_ms\})/g, String(intervalMs))
    .replace(/\$(?:__interval\b|\{__interval\})/g, formatDuration(intervalMs));

  return language === 'flux' ? result : replaceTimeFilters(result, from, to);
}
