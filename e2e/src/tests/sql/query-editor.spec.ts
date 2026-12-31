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
  PROJECT,
  createDashboard,
  datasourceRef,
  editPanel,
  lastFullHour,
  openDashboard,
  panel,
  recordQueries,
  sample,
  selectOption,
  sqlQuery,
  waitForDatasources,
} from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

test.describe('SQL query editor of a panel', () => {
  test('edits every option of a query and saves it with the dashboard', async ({ page, request }, testInfo) => {
    const dashboard = await createDashboard(request, testInfo, [
      { title: 'Rows', kind: 'TimeSeriesTable', queries: [sqlQuery('')] },
    ]);
    const range = lastFullHour();
    const queries = recordQueries(page);
    await openDashboard(page, dashboard, range);
    const editor = await editPanel(page, 'Rows');

    await selectOption(editor, 'SQL Datasource', 'sql-mysql');

    const query =
      "SELECT ts_unix_ms AS sampled, cpu, $__interval AS step FROM e2e_metrics WHERE $__timeFilter(ts_unix_ms) AND host = 'web-2'";
    const queryField = editor.getByRole('textbox', { name: 'SQL Query' });
    await selectOption(editor, /^Time Format/, 'Unix (milliseconds)');
    const timeColumn = editor.getByRole('textbox', { name: 'Time Column' });
    await timeColumn.fill('sampled');
    await timeColumn.press('Tab');
    const minStep = editor.getByRole('spinbutton', { name: 'Min Step (seconds)' });
    await minStep.fill('120');
    await minStep.press('Tab');

    // Typing does not run the query, only the button does
    await queryField.pressSequentially(query);
    expect(queries.filter(({ query: run }) => run !== '')).toEqual([]);
    await editor.getByRole('button', { name: 'Run Query' }).click();

    const sent = query
      .replace('$__interval', '120')
      .replace('$__timeFilter(ts_unix_ms)', `ts_unix_ms BETWEEN ${range.start} AND ${range.end}`);
    await expect(sample(editor, 22, range.end)).toBeVisible();
    await expect(sample(editor, 120, range.end)).toBeVisible();
    expect(queries).toContainEqual({ datasource: 'sql-mysql', query: sent });
    // Nothing but the finished query was ever sent
    expect(queries.filter(({ query: run }) => run !== sent)).toEqual([]);

    await editor.getByRole('button', { name: 'Apply' }).click();
    await expect(editor).toBeHidden();
    await expect(sample(panel(page, 'Rows'), 22, range.end)).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    await expect
      .poll(async () => {
        const response = await request.get(`/api/v1/projects/${PROJECT}/dashboards/${dashboard}`);
        return (await response.json()).spec.panels.p0.spec.queries[0].spec.plugin.spec;
      })
      .toEqual({
        datasource: datasourceRef('sql-mysql'),
        query,
        timeColumn: 'sampled',
        timeFormat: 'unix_ms',
        minStep: 120,
      });
  });

  for (const { title, key } of [
    { title: 'leaving the field', key: 'Tab' },
    { title: 'Ctrl+Enter', key: 'Control+Enter' },
  ]) {
    test(`keeps the typed query on ${title}`, async ({ page, request }, testInfo) => {
      const dashboard = await createDashboard(request, testInfo, [
        { title: 'Rows', kind: 'TimeSeriesTable', queries: [sqlQuery('')] },
      ]);
      const range = lastFullHour();
      await openDashboard(page, dashboard, range);
      const editor = await editPanel(page, 'Rows');

      const queryField = editor.getByRole('textbox', { name: 'SQL Query' });
      await queryField.fill("SELECT ts, cpu FROM e2e_metrics WHERE $__timeFilter(ts) AND host = 'web-1'");
      await queryField.press(key);
      // A click by script leaves the focus where it is, so that only the key can have handed over the query
      await editor.getByRole('button', { name: 'Apply' }).dispatchEvent('click');

      await expect(editor).toBeHidden();
      await expect(sample(panel(page, 'Rows'), 11, range.end)).toBeAttached();
    });
  }

  test('uses the default datasource unless one is chosen', async ({ page, request }, testInfo) => {
    const dashboard = await createDashboard(request, testInfo, [
      { title: 'Rows', kind: 'Table', queries: [sqlQuery('SELECT ts, cpu FROM e2e_metrics')] },
    ]);
    const queries = recordQueries(page);
    await openDashboard(page, dashboard);

    await expect(panel(page, 'Rows').getByRole('cell', { name: 'cpu' }).first()).toBeVisible();
    expect(queries.map(({ datasource }) => datasource)).toContain('sql-postgres');
  });
});
