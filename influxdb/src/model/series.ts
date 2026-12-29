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

import type { Labels, TimeSeries } from '@perses-dev/spec';

export type Points = Array<[number, number | null]>;

export interface ParsedSeries {
  /** Metric part of the name, e.g. `cpu.value`. */
  metric: string;
  labels: Labels;
  values: Points;
}

/** Collects points into one series per metric and label set. */
export class SeriesCollector {
  private readonly series = new Map<string, ParsedSeries>();

  add(metric: string, labels: Labels, point: [number, number | null]): void {
    this.points(metric, labels).push(point);
  }

  /** The points of the series with this metric and label set, to append to. */
  points(metric: string, labels: Labels): Points {
    const sorted = Object.fromEntries(Object.entries(labels).toSorted(([a], [b]) => a.localeCompare(b)));
    const key = JSON.stringify([metric, sorted]);
    let series = this.series.get(key);
    if (!series) {
      series = { metric, labels: sorted, values: [] };
      this.series.set(key, series);
    }
    return series.values;
  }

  list(): ParsedSeries[] {
    return Array.from(this.series.values(), (s) => ({ ...s, values: s.values.toSorted((a, b) => a[0] - b[0]) }));
  }
}

export function toTimeSeries({ metric, labels, values }: ParsedSeries, seriesNameFormat?: string): TimeSeries {
  const labelText = Object.entries(labels)
    .map(([key, value]) => `${key}="${value}"`)
    .join(',');
  const name = labelText ? `${metric}{${labelText}}` : metric;
  const formattedName = seriesNameFormat
    ? seriesNameFormat.replace(/\{\{\s*(.+?)\s*\}\}/g, (_, label: string) => labels[label] ?? '')
    : name;
  return { name, formattedName, labels, values };
}
