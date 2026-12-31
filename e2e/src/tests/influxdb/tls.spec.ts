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

import { createDashboard, influxQuery, openDashboard, panel, PROJECT, waitForDatasources } from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

const QL = 'SELECT "value" FROM "cpu" WHERE "host" = \'server01\' AND $__timeFilter(time)';
const SQL = "SELECT time, value FROM cpu WHERE host = 'server01' AND $__timeFilter(time)";
const FLUX =
  'from(bucket: "testbucket") |> range(start: $__timeFrom, stop: $__timeTo) ' +
  '|> filter(fn: (r) => r._measurement == "cpu" and r._field == "value" and r.host == "server01")';

const WORKING = [
  { title: 'InfluxQL on InfluxDB 1 with a private CA', datasource: 'influxdb-v1-tls', query: QL, spec: {} },
  { title: 'InfluxQL with a client certificate', datasource: 'influxdb-v1-mtls', query: QL, spec: {} },
  { title: 'InfluxQL without verifying the server', datasource: 'influxdb-v1-tls-insecure', query: QL, spec: {} },
  { title: 'SQL on InfluxDB 3', datasource: 'influxdb-v3-tls', query: SQL, spec: {} },
  {
    title: 'Flux on InfluxDB 2 with a token',
    datasource: 'influxdb-v2-tls',
    query: FLUX,
    spec: { queryLanguage: 'flux' },
  },
];

for (const { title, datasource, query, spec } of WORKING) {
  test(`queries over TLS: ${title}`, async ({ page, request }, testInfo) => {
    const dashboard = await createDashboard(request, testInfo, [
      {
        title: 'Stat',
        kind: 'StatChart',
        spec: { calculation: 'last-number' },
        queries: [influxQuery(datasource, query, spec)],
      },
    ]);
    await openDashboard(page, dashboard);

    await expect(panel(page, 'Stat').getByRole('heading', { name: '11', exact: true })).toBeVisible();
  });
}

for (const { title, datasource, reason } of [
  { title: 'a server signed by another CA', datasource: 'influxdb-v1-tls-untrusted', reason: 'unknown authority' },
  {
    title: 'a missing client certificate',
    datasource: 'influxdb-v1-mtls-no-client-cert',
    reason: 'No required SSL certificate',
  },
]) {
  test(`refuses ${title}`, async ({ request }) => {
    const url = `/proxy/projects/${PROJECT}/datasources/${datasource}/query?db=testdb&q=SHOW+MEASUREMENTS`;
    const response = await request.get(url);

    expect(response.ok()).toBeFalsy();
    expect(await response.text()).toContain(reason);
  });
}
