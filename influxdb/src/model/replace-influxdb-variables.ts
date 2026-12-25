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

import { interpolate } from '@perses-dev/components';
import type { InterpolationFormat } from '@perses-dev/components';
import type { VariableStateMap } from '@perses-dev/plugin-system';

import type { InfluxDBQueryLanguage } from '../queries/influxdb-time-series-query/influxdb-time-series-query-types';
import { SKIPPED_INFLUXQL } from './read-only-influxql';

// $name, ${name} and ${name:format}
const VARIABLE = /\$(?:(\w+)|\{(\w+)(?::(\w+))?\})/g;

const escapeInfluxQLString = (value: string): string => value.replace(/[\\'"]/g, '\\$&').replace(/\n/g, '\\n');
const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\n/g, '\\n');
const escapeSqlString = (value: string): string => value.replaceAll("'", "''");
// `${` starts the interpolation of an expression in a Flux string, which a value must not be able to write
const escapeFluxString = (value: string): string =>
  value
    .replace(/[\\"]/g, '\\$&')
    .replace(/\$\{/g, () => '\\${')
    .replace(/\n/g, '\\n');

/** Positions of the regular expression literals of an InfluxQL query. */
function regexRanges(query: string): Array<[number, number]> {
  return Array.from(query.matchAll(SKIPPED_INFLUXQL))
    .filter((match) => match[0].startsWith('/') && !match[0].startsWith('/*'))
    .map((match) => [match.index, match.index + match[0].length]);
}

/**
 * Replace the dashboard variables of a query, escaped for the place they are written to.
 *
 * - InfluxQL: escaped for a string, or for a regular expression between slashes. Several values are alternatives of the
 *   expression, as in `=~ /^$host$/`.
 * - SQL: a single value is escaped and written without quotes, several values become a list for `IN ($name)`.
 * - Flux: a single value is escaped and written without quotes, several values become a list for `set: [$name]`.
 *
 * A format, such as `${name:raw}`, and the custom value of "All" are inserted without escaping.
 */
export function replaceInfluxDBVariables(
  query: string,
  variableState: VariableStateMap,
  language: InfluxDBQueryLanguage,
): string {
  const ranges = language === 'influxql' ? regexRanges(query) : [];

  return query.replace(
    VARIABLE,
    (match, plain: string | undefined, braced: string | undefined, format: string | undefined, offset: number) => {
      const name = plain ?? braced ?? '';
      const state = variableState[name];
      if (state?.value === undefined || state.value === null) return match;

      const { value, customAllValue } = state;
      if (format) {
        const values = Array.isArray(value) ? value : [value];
        return interpolate(values, name, format.toLowerCase() as InterpolationFormat);
      }
      if (customAllValue !== undefined) return customAllValue;

      if (language === 'sql') {
        return Array.isArray(value)
          ? value.map((item) => `'${escapeSqlString(item)}'`).join(',')
          : escapeSqlString(value);
      }
      if (language === 'flux') {
        return Array.isArray(value)
          ? value.map((item) => `"${escapeFluxString(item)}"`).join(',')
          : escapeFluxString(value);
      }
      if (ranges.some(([start, end]) => offset >= start && offset < end)) {
        return Array.isArray(value) ? `(${value.map(escapeRegex).join('|')})` : escapeRegex(value);
      }
      return Array.isArray(value) ? value.map(escapeInfluxQLString).join('|') : escapeInfluxQLString(value);
    },
  );
}
