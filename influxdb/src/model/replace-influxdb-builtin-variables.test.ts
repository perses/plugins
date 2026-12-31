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

import { formatDuration, replaceInfluxDBBuiltinVariables as replace } from './replace-influxdb-builtin-variables';

const range = { start: new Date('2024-01-01T00:00:00Z'), end: new Date('2024-01-01T01:00:00Z') };
const from = '2024-01-01T00:00:00.000Z';
const to = '2024-01-01T01:00:00.000Z';

describe('replaceInfluxDBBuiltinVariables', () => {
  it.each(['influxql', 'sql'] as const)('quotes the time bounds in %s', (language) => {
    expect(replace('$__timeFrom ${__timeTo}', range, 30_000, language)).toBe(`'${from}' '${to}'`);
    expect(replace('$__timeFilter(t."time")', range, 30_000, language)).toBe(
      `t."time" >= '${from}' AND t."time" <= '${to}'`,
    );
  });

  it('uses bare times in Flux', () => {
    expect(replace('range(start: $__timeFrom, stop: $__timeTo)', range, 30_000, 'flux')).toBe(
      `range(start: ${from}, stop: ${to})`,
    );
  });

  it('emits the interval as a duration', () => {
    expect(replace('time($__interval) ${__interval} $__interval_ms', range, 60_000, 'influxql')).toBe(
      'time(60s) 60s 60000',
    );
    expect(formatDuration(500)).toBe('500ms');
  });

  it('accepts an expression with parentheses in $__timeFilter', () => {
    const second = { start: new Date(0), end: new Date(1000) };
    const expression = "date_bin(INTERVAL '1m', time, TIMESTAMP ')')";
    expect(replace(`$__timeFilter(${expression})`, second, 1000, 'sql')).toBe(
      `${expression} >= '1970-01-01T00:00:00.000Z' AND ${expression} <= '1970-01-01T00:00:01.000Z'`,
    );
    expect(replace('$__timeFilter(time', second, 1000, 'sql')).toBe('$__timeFilter(time');
  });
});
