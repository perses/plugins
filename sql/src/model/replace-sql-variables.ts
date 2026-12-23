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

import type { SQLDriver } from '../datasources/sql-datasource/sql-datasource-types';

// $name, ${name} and ${name:format}
const VARIABLE = /\$(?:(\w+)|\{(\w+)(?::(\w+))?\})/g;

// Makes a value safe to put between single quotes. MySQL and MariaDB also read a backslash as an escape.
function escapeString(value: string, driver?: SQLDriver): string {
  const escaped = driver === 'mysql' || driver === 'mariadb' ? value.replaceAll('\\', '\\\\') : value;
  return escaped.replaceAll("'", "''");
}

/**
 * Replace the dashboard variables of a SQL query.
 *
 * A single value is escaped and inserted without quotes, so the query writes `'$name'` around a string. Several values
 * become a list of quoted strings for `IN ($name)`. A format, such as `${name:raw}`, and the custom value of "All"
 * are inserted without escaping.
 *
 * @param query The SQL query that refers to variables
 * @param variableState The current values of the variables. Unknown names, such as the macros, are left untouched.
 * @param driver The driver of the datasource, which decides what has to be escaped
 *
 * @returns SQL query with the variables replaced by their values
 */
export function replaceSQLVariables(query: string, variableState: VariableStateMap = {}, driver?: SQLDriver): string {
  return query.replace(VARIABLE, (match, plainName?: string, bracedName?: string, format?: string) => {
    const name = plainName ?? bracedName ?? '';
    const state = variableState[name];
    if (state?.value === undefined || state.value === null) {
      return match;
    }

    const { value, customAllValue } = state;
    if (format) {
      const values = Array.isArray(value) ? value : [value];
      return interpolate(values, name, format.toLowerCase() as InterpolationFormat);
    }
    // Written by the author of the dashboard for the "All" choice, and possibly SQL itself
    if (customAllValue !== undefined) {
      return customAllValue;
    }
    if (Array.isArray(value)) {
      return value.map((item) => `'${escapeString(item, driver)}'`).join(',');
    }
    return escapeString(value, driver);
  });
}
