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

import { InfluxDBDatasource } from './InfluxDBDatasource';

const ok = (body: unknown): Response => new Response(JSON.stringify(body));

describe('InfluxDBDatasource', () => {
  it('supports a relative proxy URL', async () => {
    const fetch = vi.fn().mockResolvedValue(ok({ results: [] }));
    const client = InfluxDBDatasource.createClient(
      { version: 'v1', database: 'db' },
      { proxyUrl: '/proxy/globaldatasources/influx', fetch },
    );
    await client.queryInfluxQL('SHOW MEASUREMENTS');
    expect(fetch.mock.calls[0]?.[0]).toBe('/proxy/globaldatasources/influx/query?db=db&q=SHOW+MEASUREMENTS&epoch=ms');
  });

  it('keeps the path prefix of a direct URL and sends the database to InfluxDB 3', async () => {
    const fetch = vi.fn().mockResolvedValue(ok([]));
    const client = InfluxDBDatasource.createClient(
      { version: 'v3', bucket: 'b', directUrl: 'https://host/influx/' },
      { fetch },
    );
    await client.querySQL('SELECT 1');
    expect(fetch.mock.calls[0]?.[0]).toBe('https://host/influx/api/v3/query_sql');
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body)).toEqual({ db: 'b', q: 'SELECT 1', format: 'json' });
  });

  it('reports server errors and mismatching query languages', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('table not found', { status: 400 }));
    const client = InfluxDBDatasource.createClient({ version: 'v3', bucket: 'b' }, { proxyUrl: '/p', fetch });
    await expect(client.querySQL('SELECT 1')).rejects.toThrow('table not found');
    await expect(client.queryInfluxQL('DROP DATABASE b')).rejects.toThrow('read-only');
    await expect(client.queryFlux('x')).rejects.toThrow('Organization');
  });

  it('does not send InfluxQL which changes data', async () => {
    const fetch = vi.fn();
    const client = InfluxDBDatasource.createClient({ version: 'v1', database: 'db' }, { proxyUrl: '/p', fetch });
    await expect(client.queryInfluxQL('DROP DATABASE db')).rejects.toThrow('Only read-only queries are allowed');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('runs InfluxQL on a v3 datasource against its bucket', async () => {
    const fetch = vi.fn().mockResolvedValue(ok({ results: [] }));
    const client = InfluxDBDatasource.createClient({ version: 'v3', bucket: 'b' }, { proxyUrl: '/p', fetch });
    await client.queryInfluxQL('SHOW MEASUREMENTS');
    expect(fetch.mock.calls[0]?.[0]).toBe('/p/query?db=b&q=SHOW+MEASUREMENTS&epoch=ms');
  });

  it('requires a URL', () => {
    expect(() => InfluxDBDatasource.createClient({ version: 'v1' }, {})).toThrow('No URL');
  });
});
