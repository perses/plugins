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

import type { IoTDBQueryData } from '../model/iotdb-client';
import {
  buildTimeSeries,
  inferStepMs,
  isNumericType,
  isTimeType,
  timestampToMilliseconds,
} from './iotdb-query-data-model';

function queryData(columns: string[], dataTypes: string[], rows: unknown[][]): IoTDBQueryData {
  return { columns, dataTypes, rows, truncated: false };
}

describe('IoTDB query data model', () => {
  it('converts millisecond, microsecond and nanosecond timestamps', () => {
    const milliseconds = 1_700_000_000_000;

    expect(timestampToMilliseconds(milliseconds)).toBe(milliseconds);
    expect(timestampToMilliseconds(String(milliseconds))).toBe(milliseconds);
    expect(timestampToMilliseconds('1700000000000000')).toBe(milliseconds);
    expect(timestampToMilliseconds('1700000000000000000')).toBe(milliseconds);
    expect(timestampToMilliseconds('2025-01-01T00:00:00Z')).toBe(Date.parse('2025-01-01T00:00:00Z'));
    expect(timestampToMilliseconds('not a time')).toBeNull();
    expect(timestampToMilliseconds(null)).toBeNull();
  });

  it('classifies IoTDB data types', () => {
    expect(isNumericType('INT64')).toBe(true);
    expect(isNumericType('DOUBLE')).toBe(true);
    expect(isNumericType('BOOLEAN')).toBe(true);
    expect(isNumericType('STRING')).toBe(false);
    expect(isNumericType('TIMESTAMP')).toBe(false);
    expect(isTimeType('TIMESTAMP')).toBe(true);
    expect(isTimeType('STRING')).toBe(false);
  });

  it('groups rows into one series per value column and label set', () => {
    const t1 = 1_700_000_000_000;
    const t2 = 1_700_000_060_000;
    const data = queryData(
      ['time', 'device', 'temperature', 'humidity'],
      ['TIMESTAMP', 'STRING', 'FLOAT', 'DOUBLE'],
      [
        [t1, 'd1', 21.5, 50.2],
        [t2, 'd1', 22.1, 49.8],
        [t1, 'd2', 19.0, 55.0],
      ],
    );

    expect(buildTimeSeries(data)).toEqual({
      series: [
        {
          name: 'temperature{device="d1"}',
          labels: { __name__: 'temperature', device: 'd1' },
          values: [
            [t1, 21.5],
            [t2, 22.1],
          ],
        },
        {
          name: 'temperature{device="d2"}',
          labels: { __name__: 'temperature', device: 'd2' },
          values: [[t1, 19]],
        },
        {
          name: 'humidity{device="d1"}',
          labels: { __name__: 'humidity', device: 'd1' },
          values: [
            [t1, 50.2],
            [t2, 49.8],
          ],
        },
        {
          name: 'humidity{device="d2"}',
          labels: { __name__: 'humidity', device: 'd2' },
          values: [[t1, 55]],
        },
      ],
      skippedRows: 0,
      hasTimeColumn: true,
      valueColumnCount: 2,
    });
  });

  it('names a single value series after its labels', () => {
    const t1 = 1_700_000_000_000;
    const data = queryData(
      ['time', 'device', 'temperature'],
      ['TIMESTAMP', 'STRING', 'DOUBLE'],
      [
        [t1, 'd1', 21.5],
        [t1, 'd2', 19.0],
      ],
    );

    expect(buildTimeSeries(data).series).toEqual([
      { name: '{device="d1"}', labels: { device: 'd1' }, values: [[t1, 21.5]] },
      { name: '{device="d2"}', labels: { device: 'd2' }, values: [[t1, 19]] },
    ]);
  });

  it('keeps the column name when there are no labels', () => {
    const t1 = 1_700_000_000_000;
    const data = queryData(['time', 'temperature', 'humidity'], ['TIMESTAMP', 'DOUBLE', 'DOUBLE'], [[t1, 21.5, 50.2]]);

    expect(buildTimeSeries(data).series).toEqual([
      { name: 'temperature', values: [[t1, 21.5]] },
      { name: 'humidity', values: [[t1, 50.2]] },
    ]);
  });

  it('uses labelColumns for numeric tags', () => {
    const t1 = 1_700_000_000_000;
    const data = queryData(
      ['time', 'device_id', 'temperature'],
      ['TIMESTAMP', 'INT32', 'DOUBLE'],
      [
        [t1, 1, 21.5],
        [t1, 2, 19.0],
      ],
    );

    expect(buildTimeSeries(data, ['device_id']).series).toEqual([
      { name: '{device_id="1"}', labels: { device_id: '1' }, values: [[t1, 21.5]] },
      { name: '{device_id="2"}', labels: { device_id: '2' }, values: [[t1, 19]] },
    ]);
  });

  it('maps booleans to 0 and 1', () => {
    const data = queryData(
      ['time', 'is_up'],
      ['TIMESTAMP', 'BOOLEAN'],
      [
        [1, true],
        [2, false],
      ],
    );

    expect(buildTimeSeries(data).series).toEqual([
      {
        name: 'is_up',
        values: [
          [1, 1],
          [2, 0],
        ],
      },
    ]);
  });

  it('keeps null labels apart from empty labels', () => {
    const t1 = 1_700_000_000_000;
    const data = queryData(
      ['time', 'host', 'value'],
      ['TIMESTAMP', 'STRING', 'DOUBLE'],
      [
        [t1, null, 1],
        [t1, '', 2],
        [t1, 'say "hi"', 3],
      ],
    );

    expect(buildTimeSeries(data).series.map((series) => series.labels)).toEqual([
      { host: '' },
      { host: 'say "hi"' },
      {},
    ]);
  });

  it('turns null or non-numeric values into gaps and drops all-null series', () => {
    const data = queryData(
      ['time', 'value'],
      ['TIMESTAMP', 'DOUBLE'],
      [
        [1, '1.5'],
        [2, ''],
        [3, 'invalid'],
      ],
    );

    expect(buildTimeSeries(data).series).toEqual([
      {
        name: 'value',
        values: [
          [1, 1.5],
          [2, null],
          [3, null],
        ],
      },
    ]);

    const allNull = queryData(['time', 'value'], ['TIMESTAMP', 'DOUBLE'], [[1, null]]);
    expect(buildTimeSeries(allNull).series).toEqual([]);
  });

  it('returns no series without a time column', () => {
    const data = queryData(['count'], ['INT64'], [[3]]);

    expect(buildTimeSeries(data)).toEqual({
      series: [],
      skippedRows: 0,
      hasTimeColumn: false,
      valueColumnCount: 0,
    });
  });

  it('skips rows with an invalid time', () => {
    const data = queryData(
      ['time', 'value'],
      ['TIMESTAMP', 'DOUBLE'],
      [
        [1, 1.5],
        ['invalid', 2.5],
      ],
    );

    expect(buildTimeSeries(data)).toEqual({
      series: [{ name: 'value', values: [[1, 1.5]] }],
      skippedRows: 1,
      hasTimeColumn: true,
      valueColumnCount: 1,
    });
  });

  it('classifies columns from their values when data types are missing', () => {
    const t1 = 1_700_000_000_000;
    const data = queryData(['time', 'host', 'value'], [], [[t1, 'a', 1]]);

    expect(buildTimeSeries(data).series).toEqual([{ name: '{host="a"}', labels: { host: 'a' }, values: [[t1, 1]] }]);
  });

  it('converts microsecond and nanosecond timestamps in rows', () => {
    const data = queryData(
      ['time', 'value'],
      ['TIMESTAMP', 'DOUBLE'],
      [
        ['1700000000000000', 1],
        ['1700000000000000000', 2],
      ],
    );

    expect(buildTimeSeries(data).series).toEqual([
      {
        name: 'value',
        values: [
          [1_700_000_000_000, 1],
          [1_700_000_000_000, 2],
        ],
      },
    ]);
  });

  it('infers the step from the most common timestamp delta', () => {
    expect(
      inferStepMs([
        {
          name: 'value',
          values: [
            [0, 1],
            [60_000, 2],
            [120_000, 3],
            [200_000, 4],
          ],
        },
      ]),
    ).toBe(60_000);
    expect(inferStepMs([])).toBe(30_000);
  });
});
