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

import { IoTDBDatasource } from './IoTDBDatasource';

function jsonResponse(value: unknown): Response {
  return {
    ok: true,
    status: 200,
    statusText: '',
    text: () => Promise.resolve(JSON.stringify(value)),
  } as unknown as Response;
}

describe('IoTDBDatasource.createClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the custom fetch from options and not the global fetch', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValue(jsonResponse({ column_names: ['time'], data_types: ['TIMESTAMP'], values: [] }));
    const globalFetchSpy = vi.spyOn(globalThis, 'fetch');

    const client = IoTDBDatasource.createClient(
      { directUrl: 'http://iotdb.example.com:18080' },
      { proxyUrl: 'http://proxy:8080', fetch: mockFetch as unknown as typeof fetch },
    );

    await client.query({ query: 'SELECT time FROM sensor' });

    expect(mockFetch).toHaveBeenCalled();
    expect(globalFetchSpy).not.toHaveBeenCalled();
  });

  it('queries the direct URL when set', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValue(jsonResponse({ column_names: ['time'], data_types: ['TIMESTAMP'], values: [] }));

    const client = IoTDBDatasource.createClient(
      { directUrl: 'http://iotdb.example.com:18080' },
      { proxyUrl: 'http://proxy:8080', fetch: mockFetch as unknown as typeof fetch },
    );
    await client.query({ query: 'SELECT time FROM sensor' });

    const [url] = mockFetch.mock.calls[0]!;
    expect(url).toBe('http://iotdb.example.com:18080/rest/table/v1/query');
  });

  it('queries the proxy URL with the proxy headers when there is no direct URL', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValue(jsonResponse({ column_names: ['time'], data_types: ['TIMESTAMP'], values: [] }));

    const client = IoTDBDatasource.createClient(
      {
        proxy: {
          kind: 'HTTPProxy',
          spec: { url: 'http://iotdb:18080', headers: { 'X-Test': 'perses' } },
        },
      },
      { proxyUrl: '/proxy/globaldatasources/iotdb', fetch: mockFetch as unknown as typeof fetch },
    );
    await client.query({ query: 'SELECT time FROM sensor' });

    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe(`${window.location.origin}/proxy/globaldatasources/iotdb/rest/table/v1/query`);
    const headers = new Headers(init.headers);
    expect(headers.get('X-Test')).toBe('perses');
  });

  it('declares the health check path and health checks the ping endpoint', async () => {
    expect(IoTDBDatasource.healthCheckPath).toBe('/ping');

    const mockFetch = vi.fn().mockResolvedValue(jsonResponse({ code: 200, message: 'SUCCESS_STATUS' }));
    const client = IoTDBDatasource.createClient(
      { proxy: { kind: 'HTTPProxy', spec: { url: 'http://iotdb:18080', headers: { 'X-Test': 'perses' } } } },
      { proxyUrl: '/proxy/globaldatasources/iotdb', fetch: mockFetch as unknown as typeof fetch },
    );

    await expect(client.healthCheck()).resolves.toBe(true);
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe(`${window.location.origin}/proxy/globaldatasources/iotdb/ping`);
    expect(init.method).toBe('GET');
    expect(new Headers(init.headers).get('X-Test')).toBe('perses');
  });
});
