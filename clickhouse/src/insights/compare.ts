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

// This module only counts: the counts can come from any datasource.

/** How many items of the selection and of the baseline have a value of an attribute. */
export interface AttributeCount {
  attribute: string;
  value: string;
  selected: number;
  baseline: number;
}

export interface AttributeDifference extends AttributeCount {
  /** Share of the selection with the value, from 0 to 1. */
  selectedShare: number;
  /** Share of the baseline with the value, from 0 to 1. */
  baselineShare: number;
  /** How much more frequent the value is in the selection than in the baseline: `selectedShare - baselineShare`. */
  difference: number;
}

export interface RankDifferencesOptions {
  /** Attributes with more values are identifiers, which tell nothing about a group of items. Defaults to 50. */
  maxValues?: number;
  /** Maximum number of differences. Defaults to 20. */
  limit?: number;
}

/**
 * rankDifferences ranks the values of attributes by how much more frequent they are in a selection of items, e.g.
 * the slowest spans, than in a baseline, e.g. the other spans: the ones that tell the selection apart come first.
 */
export function rankDifferences(
  counts: AttributeCount[],
  totals: { selected: number; baseline: number },
  options: RankDifferencesOptions = {},
): AttributeDifference[] {
  const { maxValues = 50, limit = 20 } = options;
  const valuesPerAttribute = new Map<string, number>();
  for (const { attribute } of counts) {
    valuesPerAttribute.set(attribute, (valuesPerAttribute.get(attribute) ?? 0) + 1);
  }
  return counts
    .filter(({ attribute }) => (valuesPerAttribute.get(attribute) ?? 0) <= maxValues)
    .map(({ attribute, value, selected, baseline }): AttributeDifference => {
      const selectedShare = totals.selected > 0 ? selected / totals.selected : 0;
      const baselineShare = totals.baseline > 0 ? baseline / totals.baseline : 0;
      return {
        attribute,
        value,
        selected,
        baseline,
        selectedShare,
        baselineShare,
        difference: selectedShare - baselineShare,
      };
    })
    .filter(({ difference }) => difference > 0)
    .toSorted((a, b) => b.difference - a.difference || a.attribute.localeCompare(b.attribute))
    .slice(0, limit);
}
