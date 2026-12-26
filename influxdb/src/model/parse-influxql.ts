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

import type { InfluxDBV1Response } from '../datasources/influxdb-datasource/influxdb-datasource-types';
import { splitColumns, toValue } from './columns';
import type { ColumnOptions } from './columns';
import type { ParsedSeries } from './series';
import { SeriesCollector } from './series';

/** InfluxDB 1.x reports statement errors with HTTP 200. */
export function assertNoStatementError(response: InfluxDBV1Response): void {
  const error = response.results?.find((result) => result.error)?.error;
  if (error) {
    throw new Error(`InfluxDB query failed: ${error}`);
  }
}

/** InfluxDB 1.x cuts results off at its `max-row-limit` without an error, so they have to be told apart. */
export function truncationWarning(response: InfluxDBV1Response): string | undefined {
  return response.results?.some((result) => result.series?.some((series) => series.partial))
    ? 'The result is incomplete: InfluxDB cut it off at its max-row-limit. Narrow the query or aggregate the data.'
    : undefined;
}

/**
 * Convert an InfluxQL response (requested with `epoch=ms`). Numeric and boolean columns become series,
 * text columns (tags of a `SELECT *`, string fields) become labels.
 */
export function parseInfluxQLResponse(response: InfluxDBV1Response, options: ColumnOptions = {}): ParsedSeries[] {
  assertNoStatementError(response);
  const collector = new SeriesCollector();

  for (const result of response.results ?? []) {
    for (const { name, columns, values: rows = [], tags = {} } of result.series ?? []) {
      const timeIndex = columns.indexOf('time');
      if (timeIndex === -1) continue;

      const isText = (column: string): boolean => rows.some((row) => typeof row[columns.indexOf(column)] === 'string');
      const { labels: labelColumns, values: valueColumns } = splitColumns(
        columns.filter((column) => column !== 'time'),
        isText,
        options,
      );

      for (const row of rows) {
        const labels = { ...tags };
        for (const column of labelColumns) {
          const label = row[columns.indexOf(column)];
          if (label !== null && label !== undefined) labels[column] = String(label);
        }
        for (const column of valueColumns) {
          collector.add(`${name}.${column}`, labels, [Number(row[timeIndex]), toValue(row[columns.indexOf(column)])]);
        }
      }
    }
  }

  return collector.list().filter((series) => series.values.some(([, value]) => value !== null));
}
