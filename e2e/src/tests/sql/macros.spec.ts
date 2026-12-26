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
  createDashboard,
  datasourceRef,
  lastFullHour,
  openDashboard,
  panel,
  recordQueries,
  sample,
  sqlQuery,
  waitForDatasources,
} from './helpers';
import type { TimeRange } from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

const TIME_FORMATS = [
  { timeFormat: 'iso8601', column: 'ts', write: (ms: number): string => `'${new Date(ms).toISOString()}'` },
  { timeFormat: 'unix', column: 'ts_unix', write: (ms: number): string => String(ms / 1000) },
  { timeFormat: 'unix_ms', column: 'ts_unix_ms', write: (ms: number): string => String(ms) },
];

for (const { driver, label, datasource } of DATABASES) {
  test.describe(`SQL macros on ${label}`, () => {
    for (const { timeFormat, column, write } of TIME_FORMATS) {
      test(`filters the time range of a ${timeFormat} column`, async ({ page, request }, testInfo) => {
        // MySQL reads ISO 8601 times with a time zone designator only since 8.0.19 and MariaDB ignores it, so this
        // also proves that the database accepts what the plugin writes
        const query = `SELECT ${column} AS time, cpu FROM e2e_metrics WHERE $__timeFilter(${column}) AND host = 'web-1'`;
        const dashboard = await createDashboard(request, testInfo, [
          {
            title: 'Filtered',
            kind: 'TimeSeriesTable',
            queries: [sqlQuery(query, { datasource: datasourceRef(datasource), timeFormat })],
          },
        ]);
        const range = lastFullHour();
        const queries = recordQueries(page);
        await openDashboard(page, dashboard, range);

        const rows = panel(page, 'Filtered');
        // The rows on both ends of the range are included, and nothing outside of it
        await expect(sample(rows, 11, range.start)).toBeAttached();
        await expect(sample(rows, 11, range.end)).toBeAttached();
        await expect(rows.getByText(/^11 @\d+$/)).toHaveCount(61);
        expect(queries).toContainEqual({
          datasource,
          query: query.replace(
            `$__timeFilter(${column})`,
            `${column} BETWEEN ${write(range.start)} AND ${write(range.end)}`,
          ),
        });
      });
    }

    test('replaces $__timeFrom, $__timeTo, $__interval and $__interval_ms', async ({ page, request }, testInfo) => {
      const query =
        'SELECT ts AS time, $__interval AS step, $__interval_ms AS step_ms FROM e2e_metrics ' +
        "WHERE ts >= $__timeFrom AND ts <= $__timeTo AND host = 'web-1'";
      const spec = { datasource: datasourceRef(datasource) };
      const dashboard = await createDashboard(request, testInfo, [
        { title: 'Default step', kind: 'TimeSeriesTable', queries: [sqlQuery(query, spec)] },
        { title: 'Minimum step', kind: 'TimeSeriesTable', queries: [sqlQuery(query, { ...spec, minStep: 90 })] },
      ]);
      const range: TimeRange = lastFullHour();
      const queries = recordQueries(page);
      await openDashboard(page, dashboard, range);

      // A thousandth of the hour, unless the minimum step is wider
      await expect(sample(panel(page, 'Default step'), 3, range.end)).toBeAttached();
      await expect(sample(panel(page, 'Default step'), 3000, range.end)).toBeAttached();
      await expect(sample(panel(page, 'Minimum step'), 90, range.end)).toBeAttached();
      await expect(sample(panel(page, 'Minimum step'), 90_000, range.end)).toBeAttached();
      const from = `'${new Date(range.start).toISOString()}'`;
      const to = `'${new Date(range.end).toISOString()}'`;
      expect(queries).toContainEqual({
        datasource,
        query: query
          .replace('$__interval AS', '3 AS')
          .replace('$__interval_ms', '3000')
          .replace('$__timeFrom', from)
          .replace('$__timeTo', to),
      });
    });

    test('filters a column with a table prefix and quotes', async ({ page, request }, testInfo) => {
      const column = driver === 'postgres' ? 'm."ts"' : 'm.`ts`';
      const dashboard = await createDashboard(request, testInfo, [
        {
          title: 'Prefixed',
          kind: 'TimeSeriesTable',
          queries: [
            sqlQuery(
              `SELECT m.ts AS time, m.cpu FROM e2e_metrics m WHERE $__timeFilter(${column}) AND m.host = 'web-1'`,
              { datasource: datasourceRef(datasource) },
            ),
          ],
        },
      ]);
      const range = lastFullHour();
      await openDashboard(page, dashboard, range);

      await expect(panel(page, 'Prefixed').getByText(/^11 @\d+$/)).toHaveCount(61);
    });
  });
}

for (const { label, datasource } of DATABASES) {
  test(`filters the time range of an expression on ${label}`, async ({ page, request }, testInfo) => {
    const query = "SELECT ts AS time, cpu FROM e2e_metrics WHERE $__timeFilter(COALESCE(NULL, ts)) AND host = 'web-1'";
    const dashboard = await createDashboard(request, testInfo, [
      {
        title: 'Expression',
        kind: 'TimeSeriesTable',
        queries: [sqlQuery(query, { datasource: datasourceRef(datasource) })],
      },
    ]);
    const range = lastFullHour();
    const queries = recordQueries(page);
    await openDashboard(page, dashboard, range);

    await expect(panel(page, 'Expression').getByText(/^11 @\d+$/)).toHaveCount(61);
    const between = `BETWEEN '${new Date(range.start).toISOString()}' AND '${new Date(range.end).toISOString()}'`;
    expect(queries).toContainEqual({
      datasource,
      query: query.replace('$__timeFilter(COALESCE(NULL, ts))', `COALESCE(NULL, ts) ${between}`),
    });
  });
}
