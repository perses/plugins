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

import { expect } from '@playwright/test';
import type { APIRequestContext, Locator, Page, TestInfo } from '@playwright/test';

// Provisioned from e2e/src/data/sql. The databases are seeded by the e2e.sql files in sql/test-data.
export const PROJECT = 'e2esql';
export const SECRET = 'sql-credentials';

export const DATABASES = [
  { driver: 'postgres', label: 'PostgreSQL', datasource: 'sql-postgres' },
  { driver: 'mysql', label: 'MySQL', datasource: 'sql-mysql' },
  { driver: 'mariadb', label: 'MariaDB', datasource: 'sql-mariadb' },
] as const;

// For the explorer, which knows nothing of projects
export const GLOBAL_DATASOURCES = ['sql-global-postgres', 'sql-global-mariadb'];

export const HOUR_MS = 3_600_000;

export interface TimeRange {
  start: number;
  end: number;
}

/** An hour which starts and ends on a full minute, where the seeded rows are, so that it holds exactly 61 of them. */
export function lastFullHour(): TimeRange {
  const end = Math.floor(Date.now() / 60_000) * 60_000 - 60_000;
  return { start: end - HOUR_MS, end };
}

export interface ProxyResult {
  status: number;
  rows: Array<Record<string, unknown>>;
}

export async function queryProxy(request: APIRequestContext, datasource: string, query: string): Promise<ProxyResult> {
  const response = await request.post(`/proxy/projects/${PROJECT}/datasources/${datasource}`, { data: { query } });
  const rows = response.ok() ? ((await response.json()) as ProxyResult).rows : [];
  return { status: response.status(), rows };
}

export async function countRows(request: APIRequestContext, datasource: string): Promise<number> {
  const { rows } = await queryProxy(request, datasource, 'SELECT count(*) AS total FROM e2e_metrics');
  return Number(rows[0]?.total ?? 0);
}

/** The server may still be starting when the tests begin, as nothing reports when it has loaded its plugins. */
export async function waitForDatasources(request: APIRequestContext): Promise<void> {
  const urls = [
    ...DATABASES.map(({ datasource }) => `/proxy/projects/${PROJECT}/datasources/${datasource}`),
    ...GLOBAL_DATASOURCES.map((datasource) => `/proxy/globaldatasources/${datasource}`),
  ];
  const query = { query: 'SELECT count(*) FROM e2e_metrics' };
  await Promise.all(
    urls.map((url) =>
      expect
        .poll(async () => (await request.post(url, { data: query })).status(), { timeout: 60_000, message: url })
        .toBe(200),
    ),
  );
}

/** The address under which the server reaches the database of a provisioned datasource. */
export async function databaseHost(request: APIRequestContext, datasource: string): Promise<string> {
  const response = await request.get(`/api/v1/projects/${PROJECT}/datasources/${datasource}`);
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  return body.spec.plugin.spec.proxy.spec.host;
}

/** Collects the SQL statements the browser sends to the datasource proxy. */
export function recordQueries(page: Page): Array<{ datasource: string; query: string }> {
  const queries: Array<{ datasource: string; query: string }> = [];
  page.on('request', (request) => {
    const match = /\/proxy\/(?:projects\/[^/]+\/datasources|globaldatasources)\/([^/?]+)/.exec(request.url());
    if (match?.[1] && request.method() === 'POST') {
      queries.push({ datasource: match[1], query: request.postDataJSON().query });
    }
  });
  return queries;
}

export function sqlQuery(query: string, spec: Record<string, unknown> = {}): Record<string, unknown> {
  return { kind: 'TimeSeriesQuery', spec: { plugin: { kind: 'SQLTimeSeriesQuery', spec: { query, ...spec } } } };
}

export function datasourceRef(name: string): Record<string, string> {
  return { kind: 'SQLDatasource', name };
}

export interface PanelSetup {
  title: string;
  kind: 'TimeSeriesChart' | 'TimeSeriesTable' | 'Table' | 'StatChart' | 'GaugeChart';
  spec?: Record<string, unknown>;
  queries: Array<Record<string, unknown>>;
}

/** Creates a dashboard of its own for a test, replacing the one of an earlier run, and returns its name. */
export async function createDashboard(
  request: APIRequestContext,
  testInfo: TestInfo,
  panels: PanelSetup[],
  variables: Array<Record<string, unknown>> = [],
): Promise<string> {
  const name = `sql-${testInfo.testId}`;
  const url = `/api/v1/projects/${PROJECT}/dashboards`;
  await request.delete(`${url}/${name}`);
  const response = await request.post(url, {
    data: {
      kind: 'Dashboard',
      metadata: { name, project: PROJECT },
      spec: {
        duration: '1h',
        variables,
        panels: Object.fromEntries(
          panels.map((setup, index) => [
            `p${index}`,
            {
              kind: 'Panel',
              spec: {
                display: { name: setup.title },
                plugin: { kind: setup.kind, spec: setup.spec ?? {} },
                queries: setup.queries,
              },
            },
          ]),
        ),
        layouts: [
          {
            kind: 'Grid',
            spec: {
              items: panels.map((_, index) => ({
                x: (index % 2) * 12,
                y: Math.floor(index / 2) * 8,
                width: 12,
                height: 8,
                content: { $ref: `#/spec/panels/p${index}` },
              })),
            },
          },
        ],
      },
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  return name;
}

export async function openDashboard(page: Page, name: string, range?: TimeRange): Promise<void> {
  const params = range ? `?start=${range.start}&end=${range.end}` : '';
  await page.goto(`/projects/${PROJECT}/dashboards/${name}${params}`);
}

export function panel(page: Page, title: string): Locator {
  return page.getByRole('region', { name: title });
}

/** Opens the editor of a panel and returns it. */
export async function editPanel(page: Page, title: string): Promise<Locator> {
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await panel(page, title).hover();
  await page.getByRole('button', { name: `edit panel ${title}`, exact: true }).click();
  const editor = page.locator('.MuiDrawer-paper');
  await expect(editor.getByRole('textbox', { name: 'SQL Query' }).first()).toBeVisible();
  return editor;
}

export async function selectOption(scope: Locator, field: string | RegExp, option: string): Promise<void> {
  await scope.getByRole('combobox', { name: field }).first().click();
  // The name of a datasource is followed by its scope
  const name = new RegExp(`^${option.replace(/[()]/g, '\\$&')}( (project|global))?$`);
  await scope.page().getByRole('option', { name }).click();
}

/** The rows of a Time Series Table are listed as `value @timestamp`. */
export function sample(scope: Locator, value: number, timestampMs: number): Locator {
  return scope.getByText(`${value} @${timestampMs}`, { exact: true });
}
