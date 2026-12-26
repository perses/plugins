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

import {
  createDashboard,
  influxQuery,
  openDashboard,
  panel,
  PROJECT,
  selectOption,
  waitForDatasources,
} from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

const QUERY = 'SELECT "value" FROM "cpu" WHERE "host" = \'server01\' AND $__timeFilter(time)';

test('lists the values in a time series table', async ({ page, request }, testInfo) => {
  const dashboard = await createDashboard(request, testInfo, [
    { title: 'Series', kind: 'TimeSeriesTable', queries: [influxQuery('influxdb-v1', QUERY)] },
  ]);
  await openDashboard(page, dashboard);

  await expect(
    panel(page, 'Series')
      .getByText(/^11 @\d+$/)
      .first(),
  ).toBeVisible();
});

test('saves a query changed in the panel editor', async ({ page, request }, testInfo) => {
  const dashboard = await createDashboard(request, testInfo, [
    {
      title: 'Stat',
      kind: 'StatChart',
      spec: { calculation: 'last-number' },
      queries: [influxQuery('influxdb-v1', QUERY)],
    },
  ]);
  await openDashboard(page, dashboard);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await panel(page, 'Stat').hover();
  await page.getByRole('button', { name: 'edit panel Stat', exact: true }).click();
  const editor = page.locator('.MuiDrawer-paper');
  const changed = QUERY.replace('server01', 'server03');

  await editor.getByRole('textbox', { name: 'Query', exact: true }).fill(changed);
  await editor.getByRole('button', { name: 'Run Query' }).click();
  await expect(editor.getByRole('heading', { name: '33', exact: true })).toBeVisible();
  await editor.getByRole('button', { name: 'Apply', exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  // Perses asks whether the current time range should become the default of the dashboard
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Save Changes' });
  await confirm.click({ timeout: 2_000 }).catch(() => {});

  await expect
    .poll(async () => (await request.get(`/api/v1/projects/${PROJECT}/dashboards/${dashboard}`)).text())
    .toContain('server03');
});

test('saves the value and label columns typed in the panel editor', async ({ page, request }, testInfo) => {
  const dashboard = await createDashboard(request, testInfo, [
    {
      title: 'Stat',
      kind: 'StatChart',
      spec: { calculation: 'last-number' },
      queries: [influxQuery('influxdb-v1', QUERY)],
    },
  ]);
  await openDashboard(page, dashboard);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await panel(page, 'Stat').hover();
  await page.getByRole('button', { name: 'edit panel Stat', exact: true }).click();
  const editor = page.locator('.MuiDrawer-paper');

  await editor.getByRole('textbox', { name: 'Value Columns' }).fill(' value ,, usage ');
  await editor.getByRole('textbox', { name: 'Label Columns' }).fill('host');
  // The columns are handed on once the field is left
  await editor.getByRole('textbox', { name: 'Legend' }).click();
  await expect(editor.getByRole('textbox', { name: 'Value Columns' })).toHaveValue('value, usage');
  await editor.getByRole('button', { name: 'Apply', exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Save Changes' });
  await confirm.click({ timeout: 2_000 }).catch(() => {});

  await expect
    .poll(async () => (await request.get(`/api/v1/projects/${PROJECT}/dashboards/${dashboard}`)).text())
    .toMatch(
      /"valueColumns":\["value","usage"\].*"labelColumns":\["host"\]|"labelColumns":\["host"\].*"valueColumns":\["value","usage"\]/,
    );
});

test('creates a datasource with direct access to the database', async ({ page, request }, testInfo) => {
  const name = `direct-${testInfo.testId}`;
  const url = `/api/v1/projects/${PROJECT}/datasources/${name}`;
  await request.delete(url);
  await page.goto(`/projects/${PROJECT}/datasources`);
  await page
    .getByRole('button', { name: /add datasource/i })
    .first()
    .click();
  await page.getByLabel('Name').fill(name);
  await selectOption(page.locator('body'), 'Source', 'InfluxDB Datasource');
  await page.getByRole('textbox', { name: 'Database' }).fill('testdb');
  await page.getByRole('radio', { name: 'Direct access' }).check();
  await page.getByRole('textbox', { name: 'URL' }).fill('http://127.0.0.1:8086');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect
    .poll(async () => (await request.get(url)).json().then((body) => body.spec?.plugin.spec))
    .toEqual({ version: 'v1', database: 'testdb', directUrl: 'http://127.0.0.1:8086' });

  // The browser queries the database itself
  const dashboard = await createDashboard(request, testInfo, [
    { title: 'Direct', kind: 'StatChart', spec: { calculation: 'last-number' }, queries: [influxQuery(name, QUERY)] },
  ]);
  const direct = page.waitForRequest((r) => r.url().startsWith('http://127.0.0.1:8086/query'));
  await openDashboard(page, dashboard);
  await direct;
  await expect(panel(page, 'Direct').getByRole('heading', { name: '11', exact: true })).toBeVisible();
  await request.delete(url);
});
