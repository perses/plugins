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

import type { InfluxDBSQLRow } from '../datasources/influxdb-datasource/influxdb-datasource-types';
import { splitColumns, toValue } from './columns';
import type { ColumnOptions } from './columns';
import type { ParsedSeries } from './series';
import { SeriesCollector } from './series';

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
const HAS_ZONE = /(?:Z|[+-]\d{2}:?\d{2})$/i;

/** InfluxDB 3 returns UTC timestamps without a zone, which JavaScript would read as local time. */
export function parseUtcTimestamp(value: string): number {
  return Date.parse(HAS_ZONE.test(value) ? value : `${value}Z`);
}

/**
 * Convert the JSON rows of an SQL query. The time column is `time`, `_time` or the first timestamp column.
 * Numeric and boolean columns become series, text columns become labels.
 */
export function parseSQLResponse(rows: InfluxDBSQLRow[], options: ColumnOptions = {}): ParsedSeries[] {
  if (rows.length === 0) return [];

  // Null values are omitted from the rows, so collect the columns of all of them.
  const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  const isTimestamp = (column: string): boolean => {
    const present = rows.map((row) => row[column]).filter((value) => value !== null && value !== undefined);
    return present.length > 0 && present.every((value) => typeof value === 'string' && TIMESTAMP.test(value));
  };
  const timeColumn =
    options.timeColumn ?? ['time', '_time'].find((column) => columns.includes(column)) ?? columns.find(isTimestamp);
  if (timeColumn === undefined) {
    throw new Error('The query must return a time column');
  }
  if (!columns.includes(timeColumn)) {
    throw new Error(`Time column "${timeColumn}" not found in the query result`);
  }

  // Further timestamps are neither labels nor values
  const others = columns.filter((column) => column !== timeColumn && !isTimestamp(column));
  const text = new Set(others.filter((column) => rows.some((row) => typeof row[column] === 'string')));
  const { labels: labelColumns, values: valueColumns } = splitColumns(others, (column) => text.has(column), options);

  const collector = new SeriesCollector();
  for (const row of rows) {
    const time = parseUtcTimestamp(String(row[timeColumn]));
    if (Number.isNaN(time)) continue;

    const labels: Record<string, string> = {};
    for (const column of labelColumns) {
      const label = row[column];
      if (label !== null && label !== undefined) labels[column] = String(label);
    }
    for (const column of valueColumns) {
      collector.add(column, labels, [time, toValue(row[column])]);
    }
  }

  return collector.list().filter((series) => series.values.some(([, value]) => value !== null));
}
