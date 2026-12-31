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

import { toResultTable } from './result-table';

const info = { query: '', intervalMs: 1000 };

describe('toResultTable', () => {
  it('lists the measurement, tags and columns of InfluxQL series', () => {
    const table = toResultTable({
      ...info,
      language: 'influxql',
      response: {
        results: [{ series: [{ name: 'cpu', tags: { host: 'a' }, columns: ['time', 'mean'], values: [[0, null]] }] }],
      },
    });
    expect(table.columns).toEqual(['name', 'host', 'time', 'mean']);
    expect(table.rows).toEqual([{ name: 'cpu', host: 'a', time: '1970-01-01T00:00:00.000Z', mean: null }]);
  });

  it('keeps the columns of SQL rows and of Flux blocks', () => {
    expect(toResultTable({ ...info, language: 'sql', response: [{ a: 1 }, { b: 'x' }] }).columns).toEqual(['a', 'b']);
    const csv = ',result,_value\n,_result,1\n\n,result,host\n,_result,a\n';
    expect(toResultTable({ ...info, language: 'flux', response: csv }).columns).toEqual(['result', '_value', 'host']);
  });

  it('carries the warning of a result which was cut off', () => {
    const response = { results: [{ series: [{ name: 'c', columns: ['time'], values: [[0]], partial: true }] }] };
    expect(toResultTable({ ...info, language: 'influxql', response }).warning).toContain('max-row-limit');
  });
});
