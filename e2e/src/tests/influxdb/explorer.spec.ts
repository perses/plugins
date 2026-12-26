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
import type { Page } from '@playwright/test';

import { selectOption, waitForDatasources } from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

const QUERY = 'SELECT "value" FROM "cpu" WHERE "host" = \'server01\' AND $__timeFilter(time)';

async function openExplorer(page: Page): Promise<void> {
  await page.goto('/explore');
  await page.getByRole('tab', { name: 'InfluxDB Explorer' }).click();
  await expect(page.getByRole('textbox', { name: 'Query', exact: true })).toBeVisible();
}

test.describe('InfluxDB Explorer', () => {
  test('runs a query and shows it as table and graph', async ({ page }) => {
    await openExplorer(page);
    await selectOption(page.locator('body'), 'InfluxDB Datasource', 'influxdb-global-v1');
    await page.getByRole('textbox', { name: 'Query', exact: true }).fill(QUERY);
    await page.getByRole('button', { name: 'Run Query' }).click();

    await expect(page.getByRole('columnheader')).toHaveText(['name', 'time', 'value']);
    await expect(page.getByRole('cell', { name: '11', exact: true }).first()).toBeVisible();

    await page.getByRole('tab', { name: 'Graph' }).click();
    await expect(page.getByRole('figure').locator('canvas').first()).toBeVisible();
  });

  test('runs an unchanged query again', async ({ page }) => {
    let requests = 0;
    page.on('request', (r) => {
      if (/\/influxdb-global-v1\/query/.test(r.url())) requests++;
    });
    await openExplorer(page);
    await page.getByRole('textbox', { name: 'Query', exact: true }).fill(QUERY);
    const run = page.getByRole('button', { name: 'Run Query' });
    await run.click();
    await expect(page.getByRole('cell', { name: '11', exact: true }).first()).toBeVisible();
    const before = requests;

    await run.click();

    await expect.poll(() => requests, { timeout: 5_000 }).toBeGreaterThan(before);
  });

  test('shows the error of the database', async ({ page }) => {
    await openExplorer(page);
    await page.getByRole('textbox', { name: 'Query', exact: true }).fill('SELECT FROM');
    await page.getByRole('button', { name: 'Run Query' }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'error parsing query' })).toBeVisible();
  });
});
