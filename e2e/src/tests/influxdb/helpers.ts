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

// Provisioned from e2e/src/data/influxdb. The servers are seeded by influxdb/test-data/seed.sh.
export const PROJECT = 'e2einfluxdb';

export const DATASOURCE_KIND = 'InfluxDBDatasource';

export function influxQuery(
  datasource: string,
  query: string,
  spec: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    kind: 'TimeSeriesQuery',
    spec: {
      plugin: {
        kind: 'InfluxDBTimeSeriesQuery',
        spec: { datasource: { kind: DATASOURCE_KIND, name: datasource }, query, ...spec },
      },
    },
  };
}

export interface PanelSetup {
  title: string;
  kind: 'TimeSeriesChart' | 'TimeSeriesTable' | 'Table' | 'StatChart';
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
  const name = `influxdb-${testInfo.testId}`;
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

export async function openDashboard(page: Page, name: string): Promise<void> {
  await page.goto(`/projects/${PROJECT}/dashboards/${name}`);
}

export function panel(page: Page, title: string): Locator {
  return page.getByRole('region', { name: title });
}

export async function selectOption(scope: Locator, field: string, option: string): Promise<void> {
  await scope.getByRole('combobox', { name: field }).first().click();
  // The name of a datasource is followed by its scope
  await scope
    .page()
    .getByRole('option', { name: new RegExp(`^${option}( (project|global))?$`) })
    .click();
}

/** The server may still be starting when the tests begin, as nothing reports when it has loaded its plugins. */
export async function waitForDatasources(request: APIRequestContext): Promise<void> {
  const url = `/proxy/projects/${PROJECT}/datasources`;
  await Promise.all(
    [
      `${url}/influxdb-v1/query?db=testdb&q=SHOW+MEASUREMENTS`,
      `${url}/influxdb-v3/query?db=testdb&q=SHOW+MEASUREMENTS`,
      `${url}/influxdb-v2/query?db=testbucket&q=SHOW+MEASUREMENTS`,
    ].map((target) =>
      expect.poll(async () => (await request.get(target)).status(), { timeout: 60_000, message: target }).toBe(200),
    ),
  );
}
