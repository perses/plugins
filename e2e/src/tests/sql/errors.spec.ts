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
  DATABASES,
  countRows,
  createDashboard,
  datasourceRef,
  openDashboard,
  panel,
  sqlQuery,
  waitForDatasources,
} from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

const CASES = [
  {
    title: 'shows that a query failed',
    query: 'SELECT ts, no_such_column FROM e2e_metrics',
    error: 'SQL query failed: 500',
  },
  {
    title: 'reports a result without time column',
    query: 'SELECT host, cpu FROM e2e_metrics',
    error: 'No time column found in query result',
  },
  {
    title: 'reports an unknown time column',
    query: 'SELECT ts, cpu FROM e2e_metrics',
    spec: { timeColumn: 'sampled' },
    error: 'Time column "sampled" not found in query result',
  },
];

test.describe('errors of SQL queries', () => {
  for (const { title, query, spec, error } of CASES) {
    test(title, async ({ page, request }, testInfo) => {
      const dashboard = await createDashboard(request, testInfo, [
        { title: 'Broken', kind: 'TimeSeriesChart', queries: [sqlQuery(query, spec)] },
      ]);
      await openDashboard(page, dashboard);

      await expect(panel(page, 'Broken').getByRole('alert')).toContainText(error);
    });
  }

  test('shows an empty result as no data', async ({ page, request }, testInfo) => {
    const dashboard = await createDashboard(request, testInfo, [
      { title: 'Empty', kind: 'TimeSeriesTable', queries: [sqlQuery('SELECT ts, cpu FROM e2e_metrics WHERE 1 = 0')] },
    ]);
    await openDashboard(page, dashboard);

    await expect(panel(page, 'Empty').getByText('No data')).toBeVisible();
    await expect(panel(page, 'Empty').getByRole('alert')).toBeHidden();
  });

  for (const { driver, label, datasource } of DATABASES) {
    test(`rejects statements which write on ${label}`, async ({ page, request }, testInfo) => {
      const spec = { datasource: datasourceRef(datasource) };
      const rows = await countRows(request, datasource);
      // PostgreSQL can also delete within a statement which starts like a query, so only the read-only transaction
      // stops that one
      const hidden =
        driver === 'postgres'
          ? 'WITH gone AS (DELETE FROM e2e_metrics RETURNING *) SELECT * FROM gone'
          : 'SELECT * FROM e2e_metrics; DELETE FROM e2e_metrics';
      const dashboard = await createDashboard(request, testInfo, [
        { title: 'Delete', kind: 'TimeSeriesChart', queries: [sqlQuery('DELETE FROM e2e_metrics', spec)] },
        { title: 'Hidden', kind: 'TimeSeriesChart', queries: [sqlQuery(hidden, spec)] },
      ]);
      await openDashboard(page, dashboard);

      await expect(panel(page, 'Delete').getByRole('alert')).toContainText('only read-only queries are allowed');
      await expect(panel(page, 'Hidden').getByRole('alert')).toContainText('SQL query failed');
      expect(await countRows(request, datasource)).toBe(rows);
    });
  }
});
