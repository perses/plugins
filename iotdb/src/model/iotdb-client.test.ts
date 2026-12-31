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

import type { FetchFn } from '@perses-dev/client';

import { MAX_ROWS, formatIoTDBDateTime, healthCheck, query, replaceTimeRangePlaceholders } from './iotdb-client';

function textResponse(text: string, options: { ok?: boolean; status?: number; statusText?: string } = {}): Response {
  const status = options.status ?? 200;
  return {
    ok: options.ok ?? (status >= 200 && status < 300),
    status,
    statusText: options.statusText ?? '',
    text: () => Promise.resolve(text),
  } as unknown as Response;
}

function jsonResponse(value: unknown, options: { ok?: boolean; status?: number; statusText?: string } = {}): Response {
  return textResponse(JSON.stringify(value), options);
}

describe('IoTDB client', () => {
  it('queries the direct URL with the table model request body', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ column_names: ['time', 'value'], data_types: ['TIMESTAMP', 'DOUBLE'], values: [[1, 2.5]] }),
      );

    const response = await query(
      { query: 'SELECT time, value FROM sensor' },
      { datasourceUrl: 'http://iotdb.example.com:18080', fetch: fetchMock as unknown as FetchFn },
    );

    expect(response).toEqual({
      status: 'success',
      data: {
        columns: ['time', 'value'],
        dataTypes: ['TIMESTAMP', 'DOUBLE'],
        rows: [[1, 2.5]],
        truncated: false,
      },
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://iotdb.example.com:18080/rest/table/v1/query');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ sql: 'SELECT time, value FROM sensor', row_limit: MAX_ROWS });
  });

  it('prefixes the proxy path, sends the database and keeps the configured headers', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ column_names: ['time'], data_types: ['TIMESTAMP'], values: [] }));

    await query(
      { query: 'SELECT time FROM sensor', database: 'factory' },
      {
        datasourceUrl: '/proxy/globaldatasources/iotdb',
        headers: { 'X-Test': 'yes' },
        fetch: fetchMock as unknown as FetchFn,
      },
    );

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${window.location.origin}/proxy/globaldatasources/iotdb/rest/table/v1/query`);
    expect(JSON.parse(init.body)).toEqual({
      sql: 'SELECT time FROM sensor',
      database: 'factory',
      row_limit: MAX_ROWS,
    });
    expect(new Headers(init.headers).get('X-Test')).toBe('yes');
  });

  it('replaces the time range placeholders', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ column_names: ['time'], data_types: ['TIMESTAMP'], values: [] }));

    await query(
      {
        query: 'SELECT time FROM sensor WHERE time >= {start} AND time <= {end}',
        start: '2025-01-01T00:00:00.000+00:00',
        end: '2025-01-02T00:00:00.000+00:00',
      },
      { datasourceUrl: 'http://iotdb:18080', fetch: fetchMock as unknown as FetchFn },
    );

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body).sql).toBe(
      'SELECT time FROM sensor WHERE time >= 2025-01-01T00:00:00.000+00:00 AND time <= 2025-01-02T00:00:00.000+00:00',
    );
  });

  it('preserves nanosecond timestamps returned as JSON numbers', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        textResponse(
          '{"column_names":["time","value"],"data_types":["TIMESTAMP","DOUBLE"],"values":[[1700000000000000000,1.5]]}',
        ),
      );

    const response = await query(
      { query: 'SELECT time, value FROM sensor' },
      { datasourceUrl: 'http://iotdb:18080', fetch: fetchMock as unknown as FetchFn },
    );

    expect(response.status).toBe('success');
    expect(response.data?.rows[0]?.[0]).toBe('1700000000000000000');
  });

  it('returns an error for an IoTDB error code', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ code: 701, message: 'Table does not exist' }));

    const response = await query(
      { query: 'SELECT time FROM missing' },
      { datasourceUrl: 'http://iotdb:18080', fetch: fetchMock as unknown as FetchFn },
    );

    expect(response.status).toBe('error');
    expect(response.error).toContain('IoTDB error 701');
    expect(response.error).toContain('Table does not exist');
  });

  it('returns an error for an HTTP error', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse(
          { code: 801, message: 'WRONG_LOGIN_PASSWORD' },
          { ok: false, status: 401, statusText: 'Unauthorized' },
        ),
      );

    const response = await query(
      { query: 'SELECT time FROM sensor' },
      { datasourceUrl: 'http://iotdb:18080', fetch: fetchMock as unknown as FetchFn },
    );

    expect(response.status).toBe('error');
    expect(response.error).toContain('401 Unauthorized');
    expect(response.error).toContain('WRONG_LOGIN_PASSWORD');
  });

  it('throws for an invalid response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ not_a_result: true }));

    await expect(
      query(
        { query: 'SELECT time FROM sensor' },
        { datasourceUrl: 'http://iotdb:18080', fetch: fetchMock as unknown as FetchFn },
      ),
    ).rejects.toThrow('IoTDB returned an invalid query result: column_names is missing');
  });

  it('rejects an empty query', async () => {
    await expect(
      query({ query: '   ' }, { datasourceUrl: 'http://iotdb:18080', fetch: vi.fn() as unknown as FetchFn }),
    ).rejects.toThrow('No query provided in params');
  });

  it('forwards the abort signal', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ column_names: ['time'], data_types: ['TIMESTAMP'], values: [] }));
    const controller = new AbortController();

    await query(
      { query: 'SELECT time FROM sensor', signal: controller.signal },
      { datasourceUrl: 'http://iotdb:18080', fetch: fetchMock as unknown as FetchFn },
    );

    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.signal).toBe(controller.signal);
  });

  it('marks a result at the row limit as truncated', async () => {
    const rows = Array.from({ length: MAX_ROWS }, () => [1]);
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ column_names: ['time'], data_types: ['TIMESTAMP'], values: rows }));

    const response = await query(
      { query: 'SELECT time FROM sensor' },
      { datasourceUrl: 'http://iotdb:18080', fetch: fetchMock as unknown as FetchFn },
    );

    expect(response.data?.truncated).toBe(true);
  });

  it('allows a response without data types', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ column_names: ['time', 'value'], values: [[1, 2]] }));

    const response = await query(
      { query: 'SELECT time, value FROM sensor' },
      { datasourceUrl: 'http://iotdb:18080', fetch: fetchMock as unknown as FetchFn },
    );

    expect(response.data?.dataTypes).toEqual([]);
  });
});

describe('IoTDB health check', () => {
  it('calls /ping through the datasource URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ code: 200, message: 'SUCCESS_STATUS' }));

    await expect(
      healthCheck({ datasourceUrl: '/proxy/globaldatasources/iotdb', fetch: fetchMock as unknown as FetchFn }),
    ).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledWith(`${window.location.origin}/proxy/globaldatasources/iotdb/ping`, {
      method: 'GET',
      headers: expect.any(Headers),
    });
  });

  it('returns false for an unsuccessful check', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ code: 500, message: 'FAILED' }));

    await expect(
      healthCheck({ datasourceUrl: 'http://iotdb:18080', fetch: fetchMock as unknown as FetchFn }),
    ).resolves.toBe(false);
  });

  it('returns false when the request fails', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('connection refused'));

    await expect(
      healthCheck({ datasourceUrl: 'http://iotdb:18080', fetch: fetchMock as unknown as FetchFn }),
    ).resolves.toBe(false);
  });
});

describe('IoTDB time helpers', () => {
  it('formats a UTC timestamp with an explicit offset', () => {
    expect(formatIoTDBDateTime(new Date('2025-01-01T00:00:00.000Z'))).toBe('2025-01-01T00:00:00.000+00:00');
  });

  it('keeps unknown placeholders', () => {
    expect(replaceTimeRangePlaceholders('time >= {start}', undefined, '2025-01-02T00:00:00.000+00:00')).toBe(
      'time >= {start}',
    );
  });
});
