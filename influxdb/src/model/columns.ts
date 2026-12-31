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

/** Which columns of an InfluxQL or SQL result are what, where the guess from their values is not the wanted one. */
export interface ColumnOptions {
  /** SQL only: InfluxQL results always have a `time` column. */
  timeColumn?: string;
  /** Columns splitting the series. The text columns when not set. */
  labelColumns?: string[];
  /** Columns turned into series. Every other column when not set. */
  valueColumns?: string[];
}

export function splitColumns(
  columns: string[],
  isText: (column: string) => boolean,
  { labelColumns, valueColumns }: ColumnOptions,
): { labels: string[]; values: string[] } {
  const chosenValues = new Set(valueColumns);
  const labels = new Set(labelColumns ?? columns.filter((column) => !chosenValues.has(column) && isText(column)));
  const values = new Set(valueColumns ?? columns.filter((column) => !labels.has(column)));
  return {
    labels: columns.filter((column) => labels.has(column)),
    values: columns.filter((column) => values.has(column)),
  };
}

/** A column without a single number is not a series. */
export function toValue(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
