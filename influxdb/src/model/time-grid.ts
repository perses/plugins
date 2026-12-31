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

import type { AbsoluteTimeRange } from '@perses-dev/spec';

import type { ParsedSeries, Points } from './series';

/** Smallest step supported by the chart. */
const MIN_STEP_MS = 10;
/** Upper bound of the number of slots the chart has to fill. */
const MAX_SLOTS = 20_000;

/** Median spacing of the points of a series, undefined with less than two distinct timestamps. */
function typicalSpacing(values: Points): number | undefined {
  const deltas = values
    .slice(1)
    .map(([time], index) => time - values[index]![0])
    .filter((delta) => delta > 0)
    .toSorted((a, b) => a - b);
  return deltas[Math.floor(deltas.length / 2)];
}

/**
 * The time series chart places values on a regular grid starting at `timeRange.start`, one every `stepMs`, and leaves
 * a gap for every empty slot. Use the typical spacing of the returned points as step and move each point to the
 * nearest slot, so that jitter or a partial last window do not break the lines. Points must be sorted by time.
 */
export function alignToTimeGrid(
  series: ParsedSeries[],
  range: AbsoluteTimeRange,
  intervalMs: number,
): { series: ParsedSeries[]; timeRange: AbsoluteTimeRange; stepMs: number } {
  const populated = series.filter((s) => s.values.length > 0);
  if (populated.length === 0) {
    return { series, timeRange: range, stepMs: intervalMs };
  }

  const first = populated.reduce((min, s) => Math.min(min, s.values[0]![0]), Infinity);
  const last = populated.reduce((max, s) => Math.max(max, s.values.at(-1)![0]), -Infinity);
  const spacings = populated.map((s) => typicalSpacing(s.values)).filter((spacing) => spacing !== undefined);
  const spacing = spacings.length > 0 ? spacings.reduce((a, b) => Math.min(a, b)) : intervalMs;

  const from = Math.min(range.start.getTime(), first);
  const to = Math.max(range.end.getTime(), last);
  const stepMs = Math.max(spacing, MIN_STEP_MS, Math.ceil((to - from) / MAX_SLOTS));
  const start = first - Math.ceil((first - from) / stepMs) * stepMs;

  const snap = (values: Points): Points => {
    if (values.length === 0) return values;
    // Slots are counted from the first point of the series, so that its jitter cannot flip between two slots.
    const origin = values[0]![0];
    const originSlot = Math.round((origin - start) / stepMs);
    // Points sharing a slot are merged, the latest one wins.
    const slots = new Map(
      values.map(([time, value]) => [start + (originSlot + Math.round((time - origin) / stepMs)) * stepMs, value]),
    );
    return Array.from(slots);
  };

  return {
    series: series.map((s) => ({ ...s, values: snap(s.values) })),
    timeRange: { start: new Date(start), end: new Date(Math.max(to, last + stepMs)) },
    stepMs,
  };
}
