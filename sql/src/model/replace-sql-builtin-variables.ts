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

// A column name, optionally prefixed by a table and a schema: every part is a plain or a quoted identifier
const IDENTIFIER = /(?:\w+|"[^"]+"|`[^`]+`)/.source;
const TIME_FILTER = new RegExp(String.raw`\$__timeFilter\(\s*(${IDENTIFIER}(?:\.${IDENTIFIER})*)\s*\)`, 'g');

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

  return query
    .replace(/\$__timeFrom\b|\$\{__timeFrom\}/g, timeFrom)
    .replace(/\$__timeTo\b|\$\{__timeTo\}/g, timeTo)
    .replace(/\$__interval\b|\$\{__interval\}/g, intervalSeconds)
    .replace(/\$__interval_ms\b|\$\{__interval_ms\}/g, intervalMs.toString())
    .replace(TIME_FILTER, (_, column) => `${column} BETWEEN ${timeFrom} AND ${timeTo}`);
}
