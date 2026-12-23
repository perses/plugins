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

import {
  DATABASES,
  createDashboard,
  datasourceRef,
  openDashboard,
  panel,
  recordQueries,
  sqlQuery,
  waitForDatasources,
} from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

// db'1 has a quote which has to be escaped
const HOSTS = ['web-1', 'web-2', "db'1"];

function hostVariable(allowMultiple: boolean): Record<string, unknown> {
  return {
    kind: 'ListVariable',
    spec: {
      name: 'host',
      allowMultiple,
      allowAllValue: allowMultiple,
      defaultValue: allowMultiple ? ['web-1'] : 'web-1',
      plugin: { kind: 'StaticListVariable', spec: { values: HOSTS } },
    },
  };
}

async function pick(page: Page, variable: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: variable, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await page.keyboard.press('Escape');
}

test.describe('SQL queries with dashboard variables', () => {
  for (const { label, datasource } of DATABASES) {
    test(`escapes a single and several values on ${label}`, async ({ page, request }, testInfo) => {
      const spec = { datasource: datasourceRef(datasource) };
      const dashboard = await createDashboard(
        request,
        testInfo,
        [
          {
            title: 'Single',
            kind: 'Table',
            queries: [sqlQuery("SELECT ts, host, cpu FROM e2e_metrics WHERE host = '$single'", spec)],
          },
          {
            title: 'Multiple',
            kind: 'Table',
            queries: [sqlQuery('SELECT ts, host, cpu FROM e2e_metrics WHERE host IN ($host)', spec)],
          },
        ],
        [
          hostVariable(true),
          {
            kind: 'ListVariable',
            spec: {
              name: 'single',
              allowMultiple: false,
              allowAllValue: false,
              defaultValue: "db'1",
              plugin: { kind: 'StaticListVariable', spec: { values: HOSTS } },
            },
          },
        ],
      );
      const queries = recordQueries(page);
      await openDashboard(page, dashboard);

      const single = panel(page, 'Single');
      const multiple = panel(page, 'Multiple');
      await expect(single.getByRole('cell', { name: "db'1", exact: true })).toBeVisible();
      await expect(multiple.getByRole('cell', { name: 'web-1', exact: true })).toBeVisible();

      await pick(page, 'host', "db'1");

      await expect(multiple.getByRole('cell', { name: "db'1", exact: true })).toBeVisible();
      await expect(multiple.getByRole('cell', { name: 'web-1', exact: true })).toBeVisible();
      await expect(multiple.getByRole('cell', { name: 'web-2', exact: true })).toBeHidden();
      expect(queries).toContainEqual({
        datasource,
        query: "SELECT ts, host, cpu FROM e2e_metrics WHERE host IN ('web-1','db''1')",
      });
      expect(queries).toContainEqual({
        datasource,
        query: "SELECT ts, host, cpu FROM e2e_metrics WHERE host = 'db''1'",
      });

      await pick(page, 'host', 'All');

      await Promise.all(
        HOSTS.map((host) => expect(multiple.getByRole('cell', { name: host, exact: true })).toBeVisible()),
      );
    });
  }

  test('inserts the custom value of "All" as it is', async ({ page, request }, testInfo) => {
    const variable = hostVariable(true);
    const dashboard = await createDashboard(
      request,
      testInfo,
      [
        {
          title: 'All',
          kind: 'Table',
          queries: [sqlQuery('SELECT ts, host, cpu FROM e2e_metrics WHERE host IN ($host)')],
        },
      ],
      [
        {
          ...variable,
          spec: {
            ...(variable.spec as object),
            // SQL itself, which quoting or escaping would break
            customAllValue: "SELECT host FROM e2e_metrics WHERE host <> 'web-2'",
          },
        },
      ],
    );
    await openDashboard(page, dashboard);
    const table = panel(page, 'All');
    await expect(table.getByRole('cell', { name: 'web-1', exact: true })).toBeVisible();

    await pick(page, 'host', 'All');

    await expect(table.getByRole('cell', { name: "db'1", exact: true })).toBeVisible();
    await expect(table.getByRole('cell', { name: 'web-1', exact: true })).toBeVisible();
    await expect(table.getByRole('cell', { name: 'web-2', exact: true })).toBeHidden();
  });

  test('inserts a raw value and names the column of a macro', async ({ page, request }, testInfo) => {
    const dashboard = await createDashboard(
      request,
      testInfo,
      [
        {
          title: 'Raw',
          kind: 'Table',
          queries: [
            sqlQuery('SELECT ts, host, cpu FROM e2e_metrics WHERE $__timeFilter($column) AND ${condition:raw}'),
          ],
        },
      ],
      [
        { kind: 'TextVariable', spec: { name: 'column', value: 'ts' } },
        { kind: 'TextVariable', spec: { name: 'condition', value: "host = 'web-2'" } },
      ],
    );
    await openDashboard(page, dashboard);

    await expect(panel(page, 'Raw').getByRole('cell', { name: 'web-2', exact: true })).toBeVisible();
    await expect(panel(page, 'Raw').getByRole('cell', { name: 'web-1', exact: true })).toBeHidden();
  });

  test('switches the datasource with a datasource variable', async ({ page, request }, testInfo) => {
    // version() names the database which answers
    const query = "SELECT ts, version() AS server, cpu FROM e2e_metrics WHERE $__timeFilter(ts) AND host = 'web-1'";
    const dashboard = await createDashboard(
      request,
      testInfo,
      [{ title: 'Server', kind: 'Table', queries: [sqlQuery(query, { datasource: '$database' })] }],
      [
        {
          kind: 'ListVariable',
          spec: {
            name: 'database',
            allowMultiple: false,
            allowAllValue: false,
            defaultValue: 'sql-postgres',
            plugin: { kind: 'DatasourceVariable', spec: { datasourcePluginKind: 'SQLDatasource' } },
          },
        },
      ],
    );
    const queries = recordQueries(page);
    await openDashboard(page, dashboard);

    const server = panel(page, 'Server');
    await expect(server.getByRole('cell', { name: /^PostgreSQL 16/ })).toBeVisible();

    await pick(page, 'database', 'sql-mariadb');
    await expect(server.getByRole('cell', { name: /MariaDB/ })).toBeVisible();

    await pick(page, 'database', 'sql-mysql');
    await expect(server.getByRole('cell', { name: /^8\.4\./ })).toBeVisible();
    expect(new Set(queries.map(({ datasource }) => datasource))).toEqual(
      new Set(['sql-postgres', 'sql-mariadb', 'sql-mysql']),
    );
  });
});
