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
import type { Locator } from '@playwright/test';

import {
  createDashboard,
  datasourceRef,
  lastFullHour,
  openDashboard,
  panel,
  sample,
  sqlQuery,
  waitForDatasources,
} from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

const ALL_HOSTS = 'SELECT ts AS time, host, cpu FROM e2e_metrics WHERE $__timeFilter(ts) ORDER BY ts';
const WEB_2 = "SELECT ts AS time, cpu FROM e2e_metrics WHERE $__timeFilter(ts) AND host = 'web-2'";

/** The number of pixels of a color in the canvas of a chart. */
function pixelsOfColor(chart: Locator, rgb: number[]): Promise<number> {
  return chart.locator('canvas').evaluateAll((canvases, [red, green, blue]) => {
    let count = 0;
    for (const canvas of canvases as HTMLCanvasElement[]) {
      const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === red && data[i + 1] === green && data[i + 2] === blue && data[i + 3] === 255) {
          count++;
        }
      }
    }
    return count;
  }, rgb);
}

test.describe('panels showing SQL data', () => {
  test('draws a time series chart with one series per label', async ({ page, request }, testInfo) => {
    const dashboard = await createDashboard(request, testInfo, [
      {
        title: 'Chart',
        kind: 'TimeSeriesChart',
        spec: { legend: { position: 'bottom' } },
        queries: [sqlQuery(ALL_HOSTS)],
      },
    ]);
    await openDashboard(page, dashboard);

    const chart = panel(page, 'Chart');
    await expect(chart.getByRole('listitem')).toHaveText([
      'cpu{host="web-1"}',
      'cpu{host="web-2"}',
      `cpu{host="db'1"}`,
    ]);
    await expect(chart.locator('canvas').first()).toBeVisible();
  });

  test('lists every row in a time series table', async ({ page, request }, testInfo) => {
    const dashboard = await createDashboard(request, testInfo, [
      { title: 'Series', kind: 'TimeSeriesTable', queries: [sqlQuery(ALL_HOSTS)] },
    ]);
    const range = lastFullHour();
    await openDashboard(page, dashboard, range);

    const table = panel(page, 'Series');
    await Promise.all(
      [11, 22, 33].map((value) => expect(table.getByText(new RegExp(`^${value} @\\d+$`))).toHaveCount(61)),
    );
    await expect(sample(table, 33, range.start)).toBeAttached();
  });

  test('shows the latest value of every series and value column in a table', async ({ page, request }, testInfo) => {
    const dashboard = await createDashboard(request, testInfo, [
      {
        title: 'Latest',
        kind: 'Table',
        queries: [
          sqlQuery('SELECT ts AS time, host, cpu, memory FROM e2e_metrics WHERE $__timeFilter(ts) ORDER BY ts'),
        ],
      },
    ]);
    const range = lastFullHour();
    await openDashboard(page, dashboard, range);

    const table = panel(page, 'Latest');
    await expect(table.getByRole('row', { name: `cpu web-1 ${range.end} 11` })).toBeVisible();
    await expect(table.getByRole('row', { name: `memory web-2 ${range.end} 44` })).toBeVisible();
    // Three hosts with two value columns each, and the header
    await expect(table.getByRole('row')).toHaveCount(7);
  });

  test('makes no series of further date and time columns', async ({ page, request }, testInfo) => {
    const query = "SELECT ts AS time, ts AS created, cpu FROM e2e_metrics WHERE $__timeFilter(ts) AND host = 'web-2'";
    const dashboard = await createDashboard(request, testInfo, [
      { title: 'Series', kind: 'Table', queries: [sqlQuery(query)] },
    ]);
    const range = lastFullHour();
    await openDashboard(page, dashboard, range);

    const table = panel(page, 'Series');
    await expect(table.getByRole('row', { name: `cpu ${range.end} 22` })).toBeVisible();
    // The series and the header
    await expect(table.getByRole('row')).toHaveCount(2);
  });

  test('takes the labels and values from the chosen columns', async ({ page, request }, testInfo) => {
    const query = "SELECT ts AS time, host, cpu, memory FROM e2e_metrics WHERE $__timeFilter(ts) AND host <> 'web-2'";
    const dashboard = await createDashboard(request, testInfo, [
      {
        title: 'Chosen',
        kind: 'Table',
        queries: [sqlQuery(`${query} ORDER BY ts`, { labelColumns: ['host'], valueColumns: ['memory'] })],
      },
    ]);
    const range = lastFullHour();
    await openDashboard(page, dashboard, range);

    const table = panel(page, 'Chosen');
    await expect(table.getByRole('row', { name: `memory web-1 ${range.end} 22` })).toBeVisible();
    await expect(table.getByRole('row', { name: `memory db'1 ${range.end} 66` })).toBeVisible();
    // The series of the two hosts and the header, as cpu is not among the values
    await expect(table.getByRole('row')).toHaveCount(3);
  });

  test('shows the value in a stat chart', async ({ page, request }, testInfo) => {
    const dashboard = await createDashboard(request, testInfo, [
      { title: 'Stat', kind: 'StatChart', spec: { calculation: 'last-number' }, queries: [sqlQuery(WEB_2)] },
    ]);
    await openDashboard(page, dashboard);

    await expect(panel(page, 'Stat').getByRole('heading', { name: '22', exact: true })).toBeVisible();
  });

  test('colors a gauge by the value', async ({ page, request }, testInfo) => {
    // The gauge is drawn on a canvas, so its value is told by the color of the threshold it passes
    const spec = {
      calculation: 'last-number',
      format: { unit: 'decimal' },
      max: 100,
      thresholds: {
        steps: [
          { value: 20, color: '#ff0000' },
          { value: 30, color: '#0000ff' },
        ],
      },
    };
    const dashboard = await createDashboard(request, testInfo, [
      { title: 'Below', kind: 'GaugeChart', spec, queries: [sqlQuery(WEB_2)] },
      { title: 'Above', kind: 'GaugeChart', spec, queries: [sqlQuery(WEB_2.replace("'web-2'", "'db''1'"))] },
    ]);
    await openDashboard(page, dashboard);

    // Both gauges have the same thin ring of thresholds, so the difference is the arc up to the value: red for 22 and
    // blue for 33. Polled until the animation of the arcs has drawn enough of them.
    const below = panel(page, 'Below');
    const above = panel(page, 'Above');
    await expect
      .poll(async () => (await pixelsOfColor(below, [255, 0, 0])) - (await pixelsOfColor(above, [255, 0, 0])))
      .toBeGreaterThan(500);
    await expect
      .poll(async () => (await pixelsOfColor(above, [0, 0, 255])) - (await pixelsOfColor(below, [0, 0, 255])))
      .toBeGreaterThan(500);
  });

  test('combines several queries of one panel', async ({ page, request }, testInfo) => {
    const queries = [
      sqlQuery("SELECT ts AS time, cpu FROM e2e_metrics WHERE $__timeFilter(ts) AND host = 'web-1'", {
        datasource: datasourceRef('sql-postgres'),
      }),
      sqlQuery("SELECT ts AS time, memory FROM e2e_metrics WHERE $__timeFilter(ts) AND host = 'web-2'", {
        datasource: datasourceRef('sql-mysql'),
      }),
    ];
    const dashboard = await createDashboard(request, testInfo, [
      { title: 'Chart', kind: 'TimeSeriesChart', spec: { legend: { position: 'bottom' } }, queries },
      { title: 'Series', kind: 'TimeSeriesTable', queries },
    ]);
    const range = lastFullHour();
    await openDashboard(page, dashboard, range);

    await expect(panel(page, 'Chart').getByRole('listitem')).toHaveText(['cpu', 'memory']);
    await expect(sample(panel(page, 'Series'), 11, range.end)).toBeAttached();
    await expect(sample(panel(page, 'Series'), 44, range.end)).toBeAttached();
  });
});
