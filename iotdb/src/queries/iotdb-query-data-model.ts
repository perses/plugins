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

import type { TimeSeries } from '@perses-dev/spec';

import type { IoTDBQueryData } from '../model/iotdb-client';

export const MAX_SERIES = 1000;

const NANOSECONDS_PER_MILLISECOND = 1_000_000n;
const MICROSECONDS_PER_MILLISECOND = 1_000n;
const NANOSECOND_EPOCH_THRESHOLD = 100_000_000_000_000_000n;
const MICROSECOND_EPOCH_THRESHOLD = 100_000_000_000_000n;
const TIME_COLUMN_NAMES = new Set(['time', 'timestamp']);
const NUMERIC_TYPE =
  /^(?:tinyint|smallint|int|integer|bigint|int32|int64|float|double|real|decimal|number|boolean|bool)\b/i;

const DEFAULT_STEP_MS = 30 * 1000;

export function isNumericType(dataType: string | undefined): boolean {
  return dataType !== undefined && NUMERIC_TYPE.test(dataType);
}

export function isTimeType(dataType: string | undefined): boolean {
  return dataType !== undefined && dataType.toLowerCase().startsWith('timestamp');
}

function epochToMilliseconds(value: bigint): number {
  const absolute = value < 0n ? -value : value;
  if (absolute >= NANOSECOND_EPOCH_THRESHOLD) {
    return Number(value / NANOSECONDS_PER_MILLISECOND);
  }
  if (absolute >= MICROSECOND_EPOCH_THRESHOLD) {
    return Number(value / MICROSECONDS_PER_MILLISECOND);
  }
  return Number(value);
}

function timestampStringToMilliseconds(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  if (/^-?\d+$/.test(trimmed)) {
    try {
      return epochToMilliseconds(BigInt(trimmed));
    } catch {
      return null;
    }
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * timestampToMilliseconds converts an IoTDB timestamp to epoch milliseconds. The server timestamp precision can be
 * ms, us or ns; the unit is inferred from the magnitude and the arithmetic is done with BigInt so nanosecond
 * timestamps keep their low digits.
 */
export function timestampToMilliseconds(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return null;
    }
    const absolute = Math.abs(value);
    if (absolute >= 1e17) {
      return Math.floor(value / 1e6);
    }
    if (absolute >= 1e14) {
      return Math.floor(value / 1e3);
    }
    return value;
  }
  if (typeof value === 'string') {
    return timestampStringToMilliseconds(value);
  }
  return null;
}

function toTimeSeriesValue(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return null;
  }
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

function labelValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function firstNonNullValue(rows: unknown[][], index: number): unknown {
  for (const row of rows) {
    const value = row[index];
    if (value !== null && value !== undefined) {
      return value;
    }
  }
  return undefined;
}

interface ColumnClassification {
  timeIndex: number;
  valueIndexes: number[];
  labelIndexes: number[];
}

function findTimeIndex(columns: string[], dataTypes: string[]): number {
  const lowerCaseNames = columns.map((name) => name.toLowerCase());
  let timeIndex = columns.findIndex((_, index) => isTimeType(dataTypes[index]) && lowerCaseNames[index] === 'time');
  if (timeIndex === -1) {
    timeIndex = columns.findIndex((_, index) => isTimeType(dataTypes[index]) && lowerCaseNames[index] === 'timestamp');
  }
  if (timeIndex === -1) {
    timeIndex = columns.findIndex((_, index) => isTimeType(dataTypes[index]));
  }
  if (timeIndex === -1) {
    timeIndex = lowerCaseNames.findIndex((name) => TIME_COLUMN_NAMES.has(name));
  }
  return timeIndex;
}

function classifyColumns(data: IoTDBQueryData, labelColumns: string[]): ColumnClassification {
  const { columns, dataTypes, rows } = data;
  const timeIndex = findTimeIndex(columns, dataTypes);
  if (timeIndex === -1) {
    return { timeIndex, valueIndexes: [], labelIndexes: [] };
  }
  const requestedLabels = new Set(labelColumns.map((name) => name.toLowerCase()));
  const valueIndexes: number[] = [];
  const labelIndexes: number[] = [];

  columns.forEach((name, index) => {
    if (index === timeIndex) {
      return;
    }
    if (requestedLabels.has(name.toLowerCase())) {
      labelIndexes.push(index);
      return;
    }
    const dataType = dataTypes[index];
    if (dataType !== undefined && dataType !== '') {
      (isNumericType(dataType) ? valueIndexes : labelIndexes).push(index);
      return;
    }
    const firstValue = firstNonNullValue(rows, index);
    (typeof firstValue === 'number' || typeof firstValue === 'boolean' ? valueIndexes : labelIndexes).push(index);
  });

  return { timeIndex, valueIndexes, labelIndexes };
}

interface TimedRow {
  timestamp: number;
  row: unknown[];
}

interface SeriesGroup {
  key: string;
  labels: Record<string, string>;
  selector: string;
  rows: TimedRow[];
}

function groupRows(
  rows: unknown[][],
  labelColumns: Array<{ index: number; name: string }>,
  timeIndex: number,
): { groups: SeriesGroup[]; skippedRows: number } {
  const groups = new Map<string, SeriesGroup>();
  let skippedRows = 0;

  for (const row of rows) {
    const timestamp = timestampToMilliseconds(row[timeIndex]);
    if (timestamp === null) {
      skippedRows++;
      continue;
    }
    const key = JSON.stringify(labelColumns.map(({ index }) => row[index] ?? null));
    let group = groups.get(key);
    if (group === undefined) {
      const present = labelColumns.filter(({ index }) => row[index] !== null && row[index] !== undefined);
      const labels = Object.fromEntries(present.map(({ index, name }) => [name, labelValue(row[index])] as const));
      const selector = `{${present.map(({ name }) => `${name}=${JSON.stringify(labels[name] ?? '')}`).join(', ')}}`;
      group = { key, labels, selector, rows: [] };
      groups.set(key, group);
    }
    group.rows.push({ timestamp, row });
  }

  const sortedGroups = Array.from(groups.values()).toSorted((a, b) => (a.key < b.key ? -1 : Number(a.key > b.key)));
  return { groups: sortedGroups, skippedRows };
}

export interface TimeSeriesBuildResult {
  series: TimeSeries[];
  skippedRows: number;
  hasTimeColumn: boolean;
  valueColumnCount: number;
}

/**
 * buildTimeSeries maps an IoTDB table model result to Perses series. Number and boolean columns are values, other
 * columns are labels; labelColumns forces a column to be a label (useful for numeric tags).
 */
export function buildTimeSeries(data: IoTDBQueryData, labelColumns: string[] = []): TimeSeriesBuildResult {
  const { columns } = data;
  const classification = classifyColumns(data, labelColumns);
  const { timeIndex, valueIndexes, labelIndexes } = classification;
  if (timeIndex === -1) {
    return { series: [], skippedRows: 0, hasTimeColumn: false, valueColumnCount: 0 };
  }

  const labelColumnEntries = labelIndexes.map((index) => ({ index, name: columns[index] ?? '' }));
  const { groups, skippedRows } = groupRows(data.rows, labelColumnEntries, timeIndex);
  const multipleValueColumns = valueIndexes.length > 1;
  const series = valueIndexes.flatMap((valueIndex) => {
    const valueColumnName = columns[valueIndex] ?? '';
    return groups.flatMap(({ labels, selector, rows: groupRowsForLabels }): TimeSeries[] => {
      let hasValue = false;
      const values = groupRowsForLabels.map(({ timestamp, row }): [number, number | null] => {
        const value = toTimeSeriesValue(row[valueIndex]);
        hasValue ||= value !== null;
        return [timestamp, value];
      });
      if (!hasValue) {
        return [];
      }
      if (labelColumnEntries.length === 0) {
        return [{ name: valueColumnName, values }];
      }
      return [
        multipleValueColumns
          ? {
              name: `${valueColumnName}${selector}`,
              labels: { __name__: valueColumnName, ...labels },
              values,
            }
          : { name: selector, labels: { ...labels }, values },
      ];
    });
  });

  return {
    series,
    skippedRows,
    hasTimeColumn: true,
    valueColumnCount: valueIndexes.length,
  };
}

export function inferStepMs(series: TimeSeries[]): number {
  const timestamps = series
    .flatMap((timeSeries) => timeSeries.values.map(([timestamp]) => timestamp))
    .toSorted((a, b) => a - b);
  if (timestamps.length < 2) {
    return DEFAULT_STEP_MS;
  }

  const deltaCounts = new Map<number, number>();
  for (let index = 1; index < timestamps.length; index++) {
    const previous = timestamps[index - 1];
    const current = timestamps[index];
    if (previous === undefined || current === undefined || current <= previous) {
      continue;
    }
    const delta = current - previous;
    deltaCounts.set(delta, (deltaCounts.get(delta) ?? 0) + 1);
  }
  if (deltaCounts.size === 0) {
    return DEFAULT_STEP_MS;
  }
  const [mostCommon] = Array.from(deltaCounts.entries()).toSorted(([deltaA, countA], [deltaB, countB]) => {
    if (countA !== countB) {
      return countB - countA;
    }
    return deltaB - deltaA;
  });
  return mostCommon?.[0] ?? DEFAULT_STEP_MS;
}
