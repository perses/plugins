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

import type { TimeSeriesQueryContext } from '@perses-dev/plugin-system';

import type { IoTDBClient, IoTDBQueryData, IoTDBQueryResponse } from '../../model/iotdb-client';
import { MAX_ROWS } from '../../model/iotdb-client';
import { MAX_SERIES } from '../iotdb-query-data-model';
import { IoTDBTimeSeriesQuery } from './IoTDBTimeSeriesQuery';

const queryMock = vi.fn();
const client = { query: queryMock } as unknown as IoTDBClient;

function createContext(overrides: Partial<TimeSeriesQueryContext> = {}): TimeSeriesQueryContext {
  return {
    datasourceStore: {
      getDatasourceClient: vi.fn(async () => client),
    },
    timeRange: {
      start: new Date('2025-01-01T00:00:00.000Z'),
      end: new Date('2025-01-02T00:00:00.000Z'),
    },
    variableState: {},
    ...overrides,
  } as unknown as TimeSeriesQueryContext;
}

function queryData(columns: string[], dataTypes: string[], rows: unknown[][], truncated = false): IoTDBQueryData {
  return { columns, dataTypes, rows, truncated };
}

function successResponse(data: IoTDBQueryData): IoTDBQueryResponse {
  return { status: 'success', data };
}

describe('IoTDBTimeSeriesQuery', () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it('depends on variables in the query and database', () => {
    const { variables } = IoTDBTimeSeriesQuery.dependsOn!(
      { query: 'SELECT time, value FROM $device', database: '${tenant}_db' },
      createContext(),
    );

    expect(variables).toEqual(['device', 'tenant']);
  });

  it('creates initial options with an empty query', () => {
    expect(IoTDBTimeSeriesQuery.createInitialOptions()).toEqual({ query: '' });
  });

  it('runs the query with the time range, database and signal', async () => {
    const t1 = 1_700_000_000_000;
    const t2 = 1_700_000_060_000;
    queryMock.mockResolvedValueOnce(
      successResponse(
        queryData(
          ['time', 'device', 'temperature'],
          ['TIMESTAMP', 'STRING', 'DOUBLE'],
          [
            [t1, 'd1', 21.5],
            [t2, 'd1', 22.1],
          ],
        ),
      ),
    );
    const controller = new AbortController();

    const response = await IoTDBTimeSeriesQuery.getTimeSeriesData(
      {
        query: 'SELECT time, device, temperature FROM sensor WHERE time >= {start} AND time <= {end}',
        database: 'factory',
      },
      createContext(),
      controller.signal,
    );

    expect(queryMock).toHaveBeenLastCalledWith({
      query: 'SELECT time, device, temperature FROM sensor WHERE time >= {start} AND time <= {end}',
      database: 'factory',
      start: '2025-01-01T00:00:00.000+00:00',
      end: '2025-01-02T00:00:00.000+00:00',
      signal: controller.signal,
    });
    expect(response.series).toEqual([
      {
        name: '{device="d1"}',
        labels: { device: 'd1' },
        values: [
          [t1, 21.5],
          [t2, 22.1],
        ],
      },
    ]);
    expect(response.stepMs).toBe(60_000);
    expect(response.metadata?.executedQueryString).toBe(
      'SELECT time, device, temperature FROM sensor WHERE time >= 2025-01-01T00:00:00.000+00:00 AND time <= 2025-01-02T00:00:00.000+00:00',
    );
  });

  it('interpolates dashboard variables in the query and database', async () => {
    queryMock.mockResolvedValueOnce(successResponse(queryData(['time'], ['TIMESTAMP'], [])));

    await IoTDBTimeSeriesQuery.getTimeSeriesData(
      { query: 'SELECT time FROM $device', database: '${tenant}_db' },
      createContext({
        variableState: {
          device: { value: 'sensor', loading: false },
          tenant: { value: 'factory', loading: false },
        },
      }),
    );

    expect(queryMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        query: 'SELECT time FROM sensor',
        database: 'factory_db',
      }),
    );
  });

  it('returns an empty series list for an empty query', async () => {
    expect(await IoTDBTimeSeriesQuery.getTimeSeriesData({ query: '   ' }, createContext())).toEqual({ series: [] });
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('reports an error response', async () => {
    queryMock.mockResolvedValueOnce({ status: 'error', error: 'IoTDB error 701: Table does not exist' });

    await expect(
      IoTDBTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT time FROM missing' }, createContext()),
    ).rejects.toThrow('IoTDB error 701: Table does not exist');
  });

  it('warns for rows without a parseable time, a missing time column and no numeric columns', async () => {
    queryMock
      .mockResolvedValueOnce(
        successResponse(
          queryData(
            ['time', 'value'],
            ['TIMESTAMP', 'DOUBLE'],
            [
              [1, 1],
              ['invalid', 2],
            ],
          ),
        ),
      )
      .mockResolvedValueOnce(successResponse(queryData(['value'], ['DOUBLE'], [[1]])))
      .mockResolvedValueOnce(successResponse(queryData(['time', 'host'], ['TIMESTAMP', 'STRING'], [[1, 'a']])));

    const skipped = await IoTDBTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, createContext());
    expect(skipped.metadata?.notices?.[0]?.message).toContain('skipped');

    const withoutTime = await IoTDBTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, createContext());
    expect(withoutTime.metadata?.notices?.[0]?.message).toContain('no time column');

    const withoutValue = await IoTDBTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, createContext());
    expect(withoutValue.metadata?.notices?.[0]?.message).toContain('No numeric columns');
  });

  it('warns when the row limit or series limit is reached', async () => {
    queryMock
      .mockResolvedValueOnce(successResponse(queryData(['time', 'value'], ['TIMESTAMP', 'DOUBLE'], [], true)))
      .mockResolvedValueOnce(
        successResponse(
          queryData(
            ['time', 'device', 'value'],
            ['TIMESTAMP', 'STRING', 'DOUBLE'],
            Array.from({ length: MAX_SERIES + 1 }, (_, index) => [1, `device-${index}`, index]),
          ),
        ),
      );

    const truncated = await IoTDBTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, createContext());
    expect(truncated.metadata?.notices?.[0]?.message).toContain(String(MAX_ROWS));

    const capped = await IoTDBTimeSeriesQuery.getTimeSeriesData({ query: 'SELECT 1' }, createContext());
    expect(capped.series).toHaveLength(MAX_SERIES);
    expect(capped.metadata?.notices?.[0]?.message).toContain(String(MAX_SERIES));
  });

  it('applies labelColumns when mapping the result', async () => {
    const t1 = 1_700_000_000_000;
    queryMock.mockResolvedValueOnce(
      successResponse(queryData(['time', 'device_id', 'value'], ['TIMESTAMP', 'INT32', 'DOUBLE'], [[t1, 1, 2.5]])),
    );

    const response = await IoTDBTimeSeriesQuery.getTimeSeriesData(
      { query: 'SELECT 1', labelColumns: ['device_id'] },
      createContext(),
    );

    expect(response.series).toEqual([{ name: '{device_id="1"}', labels: { device_id: '1' }, values: [[t1, 2.5]] }]);
  });
});
