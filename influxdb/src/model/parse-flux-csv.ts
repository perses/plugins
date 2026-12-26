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

import type { ParsedSeries, Points } from './series';
import { SeriesCollector } from './series';

const NON_LABEL_COLUMNS = new Set([
  '',
  'result',
  'table',
  '_start',
  '_stop',
  '_time',
  '_value',
  '_field',
  '_measurement',
]);

/** Minimal RFC 4180 parser: handles quoted cells, escaped quotes and CRLF. Empty lines yield `['']`. */
export function parseCsv(csv: string): string[][] {
  // Without quotes, which is the usual answer of Flux, splitting is several times faster on large results
  if (!csv.includes('"')) {
    const lines = csv.replaceAll('\r', '').split('\n');
    if (lines.at(-1) === '') lines.pop();
    return lines.map((line) => line.split(','));
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (csv[i + 1] === '"') cell += csv[++i];
      else quoted = false;
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') {
      cell += char;
    }
  }
  if (cell !== '' || row.length > 0) {
    rows.push([...row, cell]);
  }

  return rows;
}

function toNumber(value: string): number | null {
  if (value === 'true') return 1;
  if (value === 'false') return 0;
  const parsed = value === '' ? NaN : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Flux reports an error in the middle of a result as a table of its own, a column named `error` is not enough. */
function isErrorHeader(header: string[]): boolean {
  const columns = header.filter((column) => column !== '');
  return columns.length === 2 && columns[0] === 'error' && columns[1] === 'reference';
}

/** The data rows of the CSV of a Flux query with their header. Each block, separated by an empty line, has its own. */
function forEachFluxRow(csv: string, visit: (header: string[], cells: string[]) => void): void {
  let header: string[] | undefined;
  let errorIndex = -1;

  for (const cells of parseCsv(csv)) {
    if (cells.length === 1 && cells[0] === '') {
      header = undefined;
    } else if (cells[0]?.startsWith('#')) {
      // Annotation rows
      continue;
    } else if (!header) {
      header = cells;
      errorIndex = isErrorHeader(header) ? header.indexOf('error') : -1;
    } else if (cells[errorIndex]) {
      throw new Error(`InfluxDB query failed: ${cells[errorIndex]}`);
    } else {
      visit(header, cells);
    }
  }
}

export function parseFluxRecords(csv: string): Array<Record<string, string>> {
  const records: Array<Record<string, string>> = [];
  forEachFluxRow(csv, (header, cells) => {
    records.push(Object.fromEntries(header.map((column, index) => [column, cells[index] ?? ''])));
  });
  return records;
}

/** Where the parts of a series are in the rows of a block. */
function columnsOf(header: string[]): {
  time: number;
  value: number;
  measurement: number;
  field: number;
  labels: Array<[string, number]>;
} {
  const time = header.indexOf('_time');
  const value = header.indexOf('_value');
  if (time === -1 || value === -1) {
    throw new Error('The query must return the _time and _value columns');
  }
  return {
    time,
    value,
    measurement: header.indexOf('_measurement'),
    field: header.indexOf('_field'),
    labels: header
      .map((column, index): [string, number] => [column, index])
      .filter(([column]) => !NON_LABEL_COLUMNS.has(column)),
  };
}

export function parseFluxCsv(csv: string): ParsedSeries[] {
  const collector = new SeriesCollector();
  let columns: ReturnType<typeof columnsOf> | undefined;
  let columnsHeader: string[] | undefined;
  // The rows of a series follow each other, so its labels only have to be put together when they change
  let lastKey = '';
  let points: Points = [];

  forEachFluxRow(csv, (header, cells) => {
    if (header !== columnsHeader || !columns) {
      columnsHeader = header;
      columns = columnsOf(header);
      lastKey = '';
    }
    const time = Date.parse(cells[columns.time] ?? '');
    const text = cells[columns.value] ?? '';
    const value = toNumber(text);
    // Text values cannot be drawn.
    if (Number.isNaN(time) || (value === null && text !== '')) return;

    const measurement = cells[columns.measurement] ?? '';
    const field = cells[columns.field] ?? '';
    let key = `${measurement}\0${field}`;
    for (const [, index] of columns.labels) key += `\0${cells[index] ?? ''}`;

    if (key !== lastKey) {
      lastKey = key;
      const labels: Record<string, string> = {};
      for (const [column, index] of columns.labels) {
        if (cells[index]) labels[column] = cells[index];
      }
      points = collector.points([measurement, field].filter(Boolean).join('.') || 'value', labels);
    }
    points.push([time, value]);
  });

  return collector.list();
}
