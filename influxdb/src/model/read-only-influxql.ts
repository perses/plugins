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

/*
 * Comments, quoted strings and identifiers, and regular expressions. A `/` only starts a regular expression where a
 * division cannot appear, so that two divisions are not mistaken for one, hiding what is between them. After a dot, that
 * is only the case behind an identifier (`db.rp./re/`): in `2./2` the dot belongs to the number.
 */
export const SKIPPED_INFLUXQL =
  /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:\\[\s\S]|[^'\\])*'?|"(?:\\[\s\S]|[^"\\])*"?|(?<=(?:=~|!~|[,(]|(?:"|\b[A-Za-z_]\w*)\.|\b(?:select|from|by))\s*)\/(?:\\[\s\S]|[^/\\\n])*\//gi;

const READ_STATEMENT = /^\s*(?:select|show|explain)\b/i;

/**
 * Throw unless the query is a single statement which only reads. InfluxDB 1.x runs statements which change data even
 * when they are sent with GET. This guards against such queries in dashboards, it is not a security boundary: whoever
 * can reach the datasource can send requests without the plugin, so the user of the datasource must be read-only.
 */
export function assertReadOnlyInfluxQL(query: string): void {
  // InfluxDB reads a carriage return as a line break, which ends a `--` comment.
  const code = query
    .replace(/\r/g, '\n')
    .replace(SKIPPED_INFLUXQL, (skipped) => (skipped.startsWith('--') || skipped.startsWith('/*') ? ' ' : ' _ '))
    .trim()
    .replace(/;$/, '');
  if (!READ_STATEMENT.test(code) || code.includes(';') || /\binto\b/i.test(code)) {
    throw new Error('Only read-only queries are allowed: a single SELECT (without INTO), SHOW or EXPLAIN statement.');
  }
}
