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

import { parseSQLResponse, parseUtcTimestamp } from './parse-sql';

describe('parseSQLResponse', () => {
  it('reads timestamps without a zone as UTC', () => {
    expect(parseUtcTimestamp('2024-01-23T10:00:00')).toBe(Date.parse('2024-01-23T10:00:00Z'));
    expect(parseUtcTimestamp('2024-01-23T10:00:00+01:00')).toBe(Date.parse('2024-01-23T09:00:00Z'));
  });

  it('splits series by the text columns and tolerates omitted nulls', () => {
    const series = parseSQLResponse([
      { host: 'a', time: '2024-01-23T10:00:10', value: 2 },
      { host: 'a', time: '2024-01-23T10:00:00', value: 1, temp: 20 },
      { host: 'b', time: '2024-01-23T10:00:00', value: 3 },
    ]);
    const t0 = Date.parse('2024-01-23T10:00:00Z');
    expect(series).toContainEqual({
      metric: 'value',
      labels: { host: 'a' },
      values: [
        [t0, 1],
        [t0 + 10_000, 2],
      ],
    });
    expect(series).toContainEqual({ metric: 'value', labels: { host: 'b' }, values: [[t0, 3]] });
    expect(series.map((s) => s.metric)).toContain('temp');
  });

  it('finds an aliased time column', () => {
    expect(parseSQLResponse([{ bucket: '2024-01-23T10:00:00', mean: 1 }])[0]?.metric).toBe('mean');
  });

  it('rejects a result without a time column', () => {
    expect(() => parseSQLResponse([{ value: 1 }])).toThrow('time column');
    expect(parseSQLResponse([])).toEqual([]);
  });
});
