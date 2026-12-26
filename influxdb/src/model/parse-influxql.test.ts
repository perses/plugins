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

import type { InfluxDBV1Response } from '../datasources/influxdb-datasource/influxdb-datasource-types';
import { parseInfluxQLResponse } from './parse-influxql';

function statement(name: string): InfluxDBV1Response['results'][number] {
  return { series: [{ name, columns: ['time', 'mean'], tags: { host: 'a' }, values: [[1000, 1]] }] };
}

describe('parseInfluxQLResponse', () => {
  it('turns text columns of SELECT * into labels', () => {
    const series = parseInfluxQLResponse({
      results: [
        {
          series: [
            {
              name: 'cpu',
              columns: ['time', 'host', 'value', 'empty'],
              values: [
                [1000, 'a', 1, null],
                [2000, 'b', 2, null],
              ],
            },
          ],
        },
      ],
    });
    expect(series).toEqual([
      { metric: 'cpu.value', labels: { host: 'a' }, values: [[1000, 1]] },
      { metric: 'cpu.value', labels: { host: 'b' }, values: [[2000, 2]] },
    ]);
  });

  it('keeps the tags and converts every statement', () => {
    const series = parseInfluxQLResponse({ results: [statement('cpu'), statement('mem')] });
    expect(series.map((s) => [s.metric, s.labels])).toEqual([
      ['cpu.mean', { host: 'a' }],
      ['mem.mean', { host: 'a' }],
    ]);
  });

  it('throws the error of a statement', () => {
    expect(() => parseInfluxQLResponse({ results: [{ error: 'database not found: x' }] })).toThrow(
      'database not found: x',
    );
  });
});
