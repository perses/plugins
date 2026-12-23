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
import type { Locator, Page } from '@playwright/test';

import { HOUR_MS, lastFullHour, recordQueries, selectOption, waitForDatasources } from './helpers';
import type { TimeRange } from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

const WEB_1 = "SELECT ts, cpu FROM e2e_metrics WHERE $__timeFilter(ts) AND host = 'web-1'";
const WEB_2 = "SELECT ts, memory FROM e2e_metrics WHERE $__timeFilter(ts) AND host = 'web-2'";

async function openExplorer(page: Page, range: TimeRange): Promise<void> {
  await page.goto(`/explore?start=${range.start}&end=${range.end}`);
  await page.getByRole('tab', { name: 'SQL Explorer' }).click();
  await expect(page.getByRole('textbox', { name: 'SQL Query' })).toBeVisible();
}

// The table shows the columns as the database returns them, so a DECIMAL keeps its digits
function cell(page: Page, value: number): Locator {
  return page.getByRole('cell', { name: new RegExp(`^${value}(\\.00)?$`) }).first();
}

test.describe('SQL Explorer', () => {
  test('runs a query and shows it as table and graph', async ({ page }) => {
    const range = lastFullHour();
    const queries = recordQueries(page);
    await openExplorer(page, range);
    await expect(page.getByRole('tab', { name: 'Table' })).toHaveAttribute('aria-selected', 'true');

    await selectOption(page.locator('body'), 'SQL Datasource', 'sql-global-mariadb');
    await page.getByRole('textbox', { name: 'SQL Query' }).fill(WEB_1);
    await page.getByRole('button', { name: 'Run Query' }).click();

    await expect(page.getByRole('columnheader')).toHaveText(['ts', 'cpu']);
    await expect(cell(page, 11)).toBeVisible();
    expect(queries.map(({ datasource }) => datasource)).toContain('sql-global-mariadb');

    await page.getByRole('tab', { name: 'Graph' }).click();
    await expect(page.getByRole('figure').locator('canvas').first()).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'SQL Query' })).toHaveValue(WEB_1);
  });

  for (const { title, datasource } of [
    { title: 'a chosen datasource', datasource: 'sql-global-mariadb' },
    { title: 'the default datasource', datasource: undefined },
  ]) {
    test(`runs an unchanged query again with ${title}`, async ({ page }) => {
      const queries = recordQueries(page);
      await openExplorer(page, lastFullHour());
      if (datasource) {
        await selectOption(page.locator('body'), 'SQL Datasource', datasource);
      }
      await page.getByRole('textbox', { name: 'SQL Query' }).fill(WEB_1);
      const run = page.getByRole('button', { name: 'Run Query' });
      await run.click();
      await expect(cell(page, 11)).toBeVisible();
      const before = queries.length;

      await run.click();

      await expect.poll(() => queries.length, { timeout: 5_000 }).toBeGreaterThan(before);
    });
  }

  test('runs two queries and keeps them when reloaded', async ({ page }) => {
    const range = lastFullHour();
    await openExplorer(page, range);
    await page.getByRole('textbox', { name: 'SQL Query' }).fill(WEB_1);
    await page.getByRole('button', { name: 'Add Query' }).click();
    const fields = page.getByRole('textbox', { name: 'SQL Query' });
    await fields.nth(1).fill(WEB_2);
    await page.getByRole('button', { name: 'Run Query' }).first().click();

    await expect(cell(page, 11)).toBeVisible();
    await expect(cell(page, 44)).toBeVisible();
    await page.getByRole('tab', { name: 'Graph' }).click();
    await expect(page.getByRole('figure').locator('canvas').first()).toBeVisible();

    await page.reload();

    await expect(page.getByRole('tab', { name: 'Graph' })).toHaveAttribute('aria-selected', 'true');
    await expect(fields).toHaveCount(2);
    await expect(fields.first()).toHaveValue(WEB_1);
    await expect(fields.nth(1)).toHaveValue(WEB_2);
    await page.getByRole('tab', { name: 'Table' }).click();
    await expect(cell(page, 11)).toBeVisible();
    await expect(cell(page, 44)).toBeVisible();
  });

  test('lists the columns of a result without time column', async ({ page }) => {
    await openExplorer(page, lastFullHour());
    const query = 'SELECT host, max(cpu) AS peak, NULL AS note FROM e2e_metrics GROUP BY host ORDER BY host';
    await page.getByRole('textbox', { name: 'SQL Query' }).fill(query);
    await page.getByRole('button', { name: 'Run Query' }).click();

    await expect(page.getByRole('columnheader')).toHaveText(['host', 'peak', 'note']);
    await expect(page.getByRole('row')).toHaveCount(4);
    await expect(page.getByRole('row').nth(1).getByRole('cell')).toHaveText(["db'1", '33', 'NULL']);
    await expect(page.getByRole('alert')).toBeHidden();

    // The hosts come sorted by name. Sorting by the number, the highest first, moves web-2 (22) above web-1 (11)
    await page.getByRole('columnheader', { name: 'peak' }).getByRole('button').click();
    await expect(page.getByRole('row').locator('td:first-child, [role="cell"]:first-child')).toHaveText([
      "db'1",
      'web-2',
      'web-1',
    ]);
  });

  test('shows the error of a query', async ({ page }) => {
    await openExplorer(page, { start: Date.now() - HOUR_MS, end: Date.now() });
    await page.getByRole('textbox', { name: 'SQL Query' }).fill('DELETE FROM e2e_metrics');
    await page.getByRole('button', { name: 'Run Query' }).click();

    await expect(page.getByRole('alert')).toContainText('only read-only queries are allowed');
  });
});
