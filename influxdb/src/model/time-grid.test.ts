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

import { alignToTimeGrid } from './time-grid';

const range = { start: new Date(3_000), end: new Date(100_000) };
const series = (...times: number[]): Parameters<typeof alignToTimeGrid>[0] => [
  { metric: 'm', labels: {}, values: times.map((time) => [time, 1]) },
];

const times = (aligned: ReturnType<typeof alignToTimeGrid>, index = 0): number[] =>
  aligned.series[index]!.values.map(([time]) => time);

describe('alignToTimeGrid', () => {
  it('keeps regular timestamps and leaves real gaps', () => {
    const aligned = alignToTimeGrid(series(10_000, 20_000, 30_000, 50_000), range, 30_000);
    expect(aligned.stepMs).toBe(10_000);
    expect(aligned.timeRange.start.getTime()).toBe(0);
    expect(times(aligned)).toEqual([10_000, 20_000, 30_000, 50_000]);
  });

  it('tolerates jitter, a partial last window and series with another phase', () => {
    const aligned = alignToTimeGrid(
      [...series(10_000, 20_012, 29_990, 40_003, 47_144), ...series(15_001, 24_998, 35_002)],
      range,
      30_000,
    );
    expect(aligned.stepMs).toBeCloseTo(10_000, -2);
    for (const index of [0, 1]) {
      const slots = times(aligned, index).map((t) => (t - aligned.timeRange.start.getTime()) / aligned.stepMs);
      // Consecutive slots, so the line is not broken
      expect(slots).toEqual(slots.map((_, i) => slots[0]! + i));
    }
    expect(times(aligned)).toHaveLength(5);
  });

  it('limits the number of slots', () => {
    const wide = { start: new Date(0), end: new Date(86_400_000) };
    const aligned = alignToTimeGrid(series(1, 2, 50_000_003), wide, 30_000);
    expect(aligned.stepMs).toBeGreaterThanOrEqual(4320);
  });

  it('uses the interval for a single point or no data', () => {
    expect(alignToTimeGrid(series(10_000), range, 30_000).stepMs).toBe(30_000);
    expect(alignToTimeGrid([], range, 30_000).timeRange).toBe(range);
  });
});
