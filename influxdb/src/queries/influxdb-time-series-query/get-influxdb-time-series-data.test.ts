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

import { InfluxDBDatasource } from '../../datasources/influxdb-datasource';
import { dependsOn, getTimeSeriesData } from './get-influxdb-time-series-data';

function context(fetch: typeof globalThis.fetch): TimeSeriesQueryContext {
  const client = InfluxDBDatasource.createClient({ version: 'v3', bucket: 'b' }, { proxyUrl: '/p', fetch });
  return {
    timeRange: { start: new Date('2024-01-01T00:00:00Z'), end: new Date('2024-01-01T01:00:00Z') },
    suggestedStepMs: 59_500,
    variableState: { host: { value: 'a', loading: false }, ds: { value: 'influx', loading: false } },
    datasourceStore: {
      listDatasourceSelectItems: vi.fn().mockResolvedValue([]),
      getDatasourceClient: vi.fn().mockResolvedValue(client),
    } as unknown as TimeSeriesQueryContext['datasourceStore'],
  };
}

const partialBody = (partial?: boolean): string =>
  JSON.stringify({ results: [{ series: [{ name: 'c', columns: ['time', 'v'], values: [[0, 1]], partial }] }] });

async function noticesOf(partial?: boolean): Promise<unknown> {
  const fetch = vi.fn().mockResolvedValue(new Response(partialBody(partial)));
  const data = await getTimeSeriesData({ query: 'SELECT v FROM c', queryLanguage: 'influxql' }, context(fetch));
  return data.metadata?.notices;
}

describe('InfluxDB time series query', () => {
  it('defaults to SQL on v3, replaces macros and variables and formats the legend', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify([{ host: 'a', time: '2024-01-01T00:10:00', value: 1 }])));
    const data = await getTimeSeriesData(
      { query: "SELECT '$__interval' WHERE host = '$host'", seriesNameFormat: 'on {{host}}' },
      context(fetch),
    );
    expect(data.metadata?.executedQueryString).toBe("SELECT '60s' WHERE host = 'a'");
    expect(data.series[0]?.formattedName).toBe('on a');
    expect(data.series[0]?.name).toBe('value{host="a"}');
  });

  it('does not use an interval shorter than 10s', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('[]'));
    const data = await getTimeSeriesData({ query: '$__interval' }, { ...context(fetch), suggestedStepMs: 2000 });
    expect(data.metadata?.executedQueryString).toBe('10s');
  });

  it('takes the minimum step and the chosen columns of the query', async () => {
    const rows = [{ at: '2024-01-01T00:10:00', host: 'a', cpu: 1, memory: 2 }];
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(rows)));
    const data = await getTimeSeriesData(
      { query: '$__interval', minStep: 120, timeColumn: 'at', valueColumns: ['memory'] },
      context(fetch),
    );
    expect(data.metadata?.executedQueryString).toBe('120s');
    expect(data.series.map((series) => series.name)).toEqual(['memory{host="a"}']);
  });

  it('does not query without a query', async () => {
    const fetch = vi.fn();
    expect(await getTimeSeriesData({ query: '' }, context(fetch))).toEqual({ series: [] });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('depends on the variables of the query, the legend and the datasource', () => {
    const spec = { query: '$a $__interval', seriesNameFormat: '$b', datasource: '$ds' };
    expect(dependsOn(spec, context(vi.fn())).variables).toEqual(expect.arrayContaining(['a', 'b', 'ds']));
  });

  it('warns when InfluxDB 1.x cut the result off at its row limit', async () => {
    expect(await noticesOf(true)).toEqual([{ type: 'warning', message: expect.stringContaining('max-row-limit') }]);
    expect(await noticesOf()).toBeUndefined();
  });
});
