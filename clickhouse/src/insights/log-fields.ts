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

// This module only depends on the data model of Perses: it works for the logs of any datasource.
import type { LogEntry } from '@perses-dev/spec';

export interface FieldValue {
  value: string;
  /** Number of logs with this value. */
  count: number;
}

export interface FieldSummary {
  name: string;
  /** Number of logs with the field. */
  count: number;
  /** Number of different values of the field. */
  distinct: number;
  /** The most frequent values, the most frequent first. */
  values: FieldValue[];
  /** Every value of the field, the most frequent first. */
  allValues: FieldValue[];
}

// Fields with more values, nearly all different, are identifiers: filtering on one of their values keeps a log or two.
const IDENTIFIER_VALUES = 20;
const IDENTIFIER_SHARE = 0.9;

/** How telling a field is: fields with several values first, then identifiers, then fields with a single value. */
function tier(field: FieldSummary): number {
  if (field.distinct === 1) return 2;
  return field.distinct > IDENTIFIER_VALUES && field.distinct >= field.count * IDENTIFIER_SHARE ? 1 : 0;
}

/**
 * summarizeFields counts the values of the labels of logs. The fields worth filtering on come first: the ones of
 * most logs with several values, rather than identifiers, whose every value is different, or the fields with a
 * single value.
 */
export function summarizeFields(entries: LogEntry[], maxValues = 5): FieldSummary[] {
  const counts = new Map<string, Map<string, number>>();
  for (const { labels } of entries) {
    for (const [name, value] of Object.entries(labels)) {
      let values = counts.get(name);
      if (!values) {
        values = new Map();
        counts.set(name, values);
      }
      values.set(value, (values.get(value) ?? 0) + 1);
    }
  }
  const summaries: FieldSummary[] = [];
  for (const [name, values] of counts) {
    let count = 0;
    for (const valueCount of values.values()) count += valueCount;
    const sorted = [...values].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    summaries.push({
      name,
      count,
      distinct: values.size,
      values: sorted.slice(0, maxValues).map(([value, valueCount]) => ({ value, count: valueCount })),
      allValues: sorted.map(([value, valueCount]) => ({ value, count: valueCount })),
    });
  }
  return summaries.toSorted(
    (a, b) => tier(a) - tier(b) || b.count - a.count || a.distinct - b.distinct || a.name.localeCompare(b.name),
  );
}
