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

import { createDashboard, lastFullHour, openDashboard, panel, sqlQuery, waitForDatasources } from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

const COLOR = [255, 0, 255];
const MINUTE_MS = 60_000;

/** The columns of the canvas, counted from the left, which hold a pixel of the series. */
function drawnColumns(chart: Locator): Promise<number[]> {
  return chart.locator('canvas').evaluateAll((canvases, [red, green, blue]) => {
    const columns = new Set<number>();
    for (const canvas of canvases as HTMLCanvasElement[]) {
      const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === red && data[i + 1] === green && data[i + 2] === blue && data[i + 3] === 255) {
          columns.add((i / 4) % canvas.width);
        }
      }
    }
    return [...columns].toSorted((a, b) => a - b);
  }, COLOR);
}

/** The shares of the drawn width at which the widest hole of a series starts and ends. */
function widestHole(columns: number[]): { width: number; from: number; to: number; extent: number } {
  const first = columns[0] ?? 0;
  const extent = (columns.at(-1) ?? 0) - first;
  let hole = { width: 0, from: 0, to: 0 };
  for (let i = 1; i < columns.length; i++) {
    const [left, right] = [columns[i - 1] ?? 0, columns[i] ?? 0];
    const width = (right - left - 1) / extent;
    if (width > hole.width) {
      hole = { width, from: (left - first) / extent, to: (right - first) / extent };
    }
  }
  return { ...hole, extent };
}

test.describe('what a time series chart draws of SQL data', () => {
  for (const { title, connectNulls } of [
    { title: 'leaves a gap where rows are missing', connectNulls: false },
    { title: 'connects the points across missing rows where asked to', connectNulls: true },
  ]) {
    test(title, async ({ page, request }, testInfo) => {
      const range = lastFullHour();
      const at = (minute: number): string => new Date(range.start + minute * MINUTE_MS).toISOString();
      // An hour without the rows of its middle third
      const query =
        "SELECT ts, cpu FROM e2e_metrics WHERE $__timeFilter(ts) AND host = 'web-1' " +
        `AND (ts <= '${at(20)}' OR ts >= '${at(40)}') ORDER BY ts`;
      const dashboard = await createDashboard(request, testInfo, [
        {
          title: 'Chart',
          kind: 'TimeSeriesChart',
          spec: {
            visual: { lineWidth: 3, connectNulls },
            querySettings: [{ queryIndex: 0, colorMode: 'fixed-single', colorValue: '#ff00ff' }],
          },
          queries: [sqlQuery(query)],
        },
      ]);
      await openDashboard(page, dashboard, range);
      const chart = panel(page, 'Chart');

      await expect.poll(async () => (await drawnColumns(chart)).length).toBeGreaterThan(100);
      // The chart animates its lines
      await expect
        .poll(async () => {
          const before = (await drawnColumns(chart)).length;
          await page.waitForTimeout(500);
          return (await drawnColumns(chart)).length - before;
        })
        .toBe(0);
      const hole = widestHole(await drawnColumns(chart));
      const canvasWidth = await chart
        .locator('canvas')
        .first()
        .evaluate((canvas: HTMLCanvasElement) => canvas.width);

      // The line spans the chart, so that the first and the newest row are drawn
      expect(hole.extent / canvasWidth).toBeGreaterThan(0.75);
      if (connectNulls) {
        expect(hole.width).toBeLessThan(0.02);
      } else {
        expect(hole.from).toBeCloseTo(1 / 3, 1);
        expect(hole.to).toBeCloseTo(2 / 3, 1);
      }
    });
  }
});
