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

import { expect, test } from '@playwright/test';

import { createDashboard, influxQuery, openDashboard, panel, waitForDatasources } from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

const INFLUXQL = 'SELECT mean("value") FROM "cpu" WHERE $__timeFilter(time) GROUP BY time($__interval), "host"';
const SQL =
  "SELECT date_bin(INTERVAL '$__interval', time) AS time, host, avg(value) AS value FROM cpu " +
  'WHERE $__timeFilter(time) GROUP BY 1, 2 ORDER BY 1';
const FLUX =
  'from(bucket: "testbucket") |> range(start: $__timeFrom, stop: $__timeTo) ' +
  '|> filter(fn: (r) => r._measurement == "cpu" and r._field == "value") ' +
  '|> aggregateWindow(every: $__interval, fn: mean)';

const CASES = [
  { title: 'InfluxQL on InfluxDB 1', datasource: 'influxdb-v1', query: INFLUXQL, spec: {}, name: 'cpu.mean{host=' },
  {
    title: 'InfluxQL on InfluxDB 2',
    datasource: 'influxdb-v2',
    query: INFLUXQL,
    spec: { queryLanguage: 'influxql' },
    name: 'cpu.mean{host=',
  },
  {
    title: 'InfluxQL on InfluxDB 3',
    datasource: 'influxdb-v3',
    query: INFLUXQL,
    spec: { queryLanguage: 'influxql' },
    name: 'cpu.mean{host=',
  },
  { title: 'SQL on InfluxDB 3', datasource: 'influxdb-v3', query: SQL, spec: {}, name: 'value{host=' },
  {
    title: 'Flux on InfluxDB 2',
    datasource: 'influxdb-v2',
    query: FLUX,
    spec: { queryLanguage: 'flux' },
    name: 'cpu.value{',
  },
];

test.describe('panels showing InfluxDB data', () => {
  for (const { title, datasource, query, spec, name } of CASES) {
    test(`draws one series per host with ${title}`, async ({ page, request }, testInfo) => {
      const dashboard = await createDashboard(request, testInfo, [
        {
          title: 'Chart',
          kind: 'TimeSeriesChart',
          spec: { legend: { position: 'bottom' } },
          queries: [influxQuery(datasource, query, spec)],
        },
      ]);
      await openDashboard(page, dashboard);

      const items = panel(page, 'Chart').getByRole('listitem');
      await expect(items).toHaveCount(3);
      await expect(items.first()).toContainText(name);
      await expect(panel(page, 'Chart').locator('canvas').first()).toBeVisible();
    });
  }

  test('takes the legend, the labels and the values of the query', async ({ page, request }, testInfo) => {
    const query = 'SELECT time, host, region, value, load FROM cpu WHERE $__timeFilter(time) ORDER BY time';
    const spec = { labelColumns: ['host'], valueColumns: ['load'], seriesNameFormat: 'load of {{host}}' };
    const dashboard = await createDashboard(request, testInfo, [
      {
        title: 'Chart',
        kind: 'TimeSeriesChart',
        spec: { legend: { position: 'bottom' } },
        queries: [influxQuery('influxdb-v3', query, spec)],
      },
    ]);
    await openDashboard(page, dashboard);

    const items = panel(page, 'Chart').getByRole('listitem');
    await expect(items).toHaveCount(3);
    // The database decides the order of rows with the same time
    expect((await items.allTextContents()).toSorted()).toEqual([
      'load of server01',
      'load of server02',
      'load of server03',
    ]);
  });

  test('replaces dashboard variables, also in a regular expression', async ({ page, request }, testInfo) => {
    const query = 'SELECT last("value") FROM "cpu" WHERE "host" =~ /^$host$/ AND $__timeFilter(time) GROUP BY "host"';
    const dashboard = await createDashboard(
      request,
      testInfo,
      [
        {
          title: 'Stat',
          kind: 'StatChart',
          spec: { calculation: 'last-number' },
          queries: [influxQuery('influxdb-v1', query, { datasource: '$ds' })],
        },
      ],
      [
        {
          kind: 'TextVariable',
          spec: { name: 'host', value: 'server02' },
        },
        {
          kind: 'ListVariable',
          spec: {
            name: 'ds',
            allowMultiple: false,
            allowAllValue: false,
            defaultValue: 'influxdb-v1',
            plugin: { kind: 'DatasourceVariable', spec: { datasourcePluginKind: 'InfluxDBDatasource' } },
          },
        },
      ],
    );
    await openDashboard(page, dashboard);

    await expect(panel(page, 'Stat').getByRole('heading', { name: '22', exact: true })).toBeVisible();
  });

  test('refuses InfluxQL which changes data and shows why', async ({ page, request }, testInfo) => {
    const dashboard = await createDashboard(request, testInfo, [
      { title: 'Drop', kind: 'TimeSeriesChart', queries: [influxQuery('influxdb-v1', 'DROP MEASUREMENT "cpu"')] },
    ]);
    const sent: string[] = [];
    page.on('request', (r) => {
      if (/\/influxdb-v1\/query/.test(r.url())) sent.push(r.url());
    });
    await openDashboard(page, dashboard);

    await panel(page, 'Drop').getByRole('button', { name: /error/i }).hover();
    await expect(page.getByText(/Only read-only queries are allowed/).first()).toBeVisible();
    expect(sent).toEqual([]);
  });
});
