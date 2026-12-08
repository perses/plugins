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

import type { AttributeCount } from '../../insights/compare';
import type { ClickHouseQueryResponse } from '../../model/click-house-client';
import { mapKeyExpression } from '../../model/schema';
import { toNumber, toText } from '../../model/values';
import { builderConditions } from '../../query-builder/build-query';
import type { ClickHouseQueryBuilderSpec } from '../../query-builder/query-builder-types';

/** The spans compared with the other ones: the slowest ones, or the failed ones. */
export type SpanSelection = 'slowest' | 'errors';

export const SELECTION_LABELS: Record<SpanSelection, string> = {
  slowest: 'Slowest 10% of the spans',
  errors: 'Spans in error',
};

// Spans read to compare: a sample, so that the comparison stays fast on a large table.
const SAMPLE_SPANS = 100_000;
// The attribute counting every span: its counts are the totals of the selection and of the baseline.
const TOTAL = '__total__';
// Columns of the spans of the OpenTelemetry Collector worth comparing, and their maps of attributes.
const SPAN_COLUMNS = ['ServiceName', 'SpanName', 'SpanKind', 'StatusCode'];
const SPAN_MAPS = ['SpanAttributes', 'ResourceAttributes'];

export interface CompareSource {
  /** Table of the spans, in the OpenTelemetry schema. */
  table: string;
  /** Conditions the spans meet, e.g. the filters of the trace search: they are the ones compared. */
  conditions: string[];
}

/** compareSource returns the spans a trace search compares: the ones meeting its filters, in its time range. */
export function compareSource(builder: ClickHouseQueryBuilderSpec | undefined, defaultTable: string): CompareSource {
  if (builder === undefined) return { table: defaultTable, conditions: ['$__timeFilter(Timestamp)'] };
  return { table: builder.table, conditions: builderConditions(builder, builder.timeColumn?.trim() || 'Timestamp') };
}

function selectionCondition(selection: SpanSelection, source: CompareSource, where: string): string {
  if (selection === 'errors') return "StatusCode = 'Error'";
  return `Duration > (SELECT quantile(0.9)(Duration) FROM ${source.table} ${where})`;
}

/**
 * compareQuery returns the statement counting, for each value of the attributes of the spans, how many of the
 * selected spans and of the other ones have it, on a sample of the spans. Its `__total__` row counts the spans.
 */
export function compareQuery(selection: SpanSelection, source: CompareSource): string {
  const where = source.conditions.length === 0 ? '' : `WHERE ${source.conditions.join(' AND ')}`;
  const pairs = [
    `[('${TOTAL}', '')]`,
    `[${SPAN_COLUMNS.map((column) => `('${column}', toString(${column}))`).join(', ')}]`,
    ...SPAN_MAPS.map((map) => `arrayMap((k, v) -> (concat('${map}.', k), v), mapKeys(${map}), mapValues(${map}))`),
  ];
  return [
    'SELECT entry.1 AS attribute, entry.2 AS value, countIf(is_selected) AS selected_spans, countIf(NOT is_selected) AS other_spans',
    'FROM (',
    `  SELECT ${selectionCondition(selection, source, where)} AS is_selected, arrayJoin(arrayConcat(${pairs.join(', ')})) AS entry`,
    `  FROM (SELECT ${[...SPAN_COLUMNS, 'Duration', ...SPAN_MAPS].join(', ')} FROM ${source.table} ${where} LIMIT ${SAMPLE_SPANS})`,
    ')',
    'GROUP BY attribute, value',
  ].join('\n');
}

// The attribute a selection is made of tells nothing about it.
const SELECTION_ATTRIBUTES: Record<SpanSelection, string | undefined> = { slowest: undefined, errors: 'StatusCode' };

/**
 * readComparison returns the counts of a comparison, without the attribute the selection is made of, and the totals
 * of the selection and of the baseline.
 */
export function readComparison(
  response: Pick<ClickHouseQueryResponse, 'rows'>,
  selection: SpanSelection,
): {
  counts: AttributeCount[];
  totals: { selected: number; baseline: number };
} {
  const counts: AttributeCount[] = [];
  const totals = { selected: 0, baseline: 0 };
  for (const [attribute, value, selected, baseline] of response.rows) {
    const count = { selected: toNumber(selected) ?? 0, baseline: toNumber(baseline) ?? 0 };
    if (attribute === TOTAL) Object.assign(totals, count);
    else if (attribute !== SELECTION_ATTRIBUTES[selection]) {
      counts.push({ attribute: toText(attribute), value: toText(value), ...count });
    }
  }
  return { counts, totals };
}

/** attributeExpression returns the expression of an attribute of the comparison, to filter the spans on it. */
export function attributeExpression(attribute: string): string {
  const map = SPAN_MAPS.find((name) => attribute.startsWith(`${name}.`));
  return map ? mapKeyExpression(map, attribute.slice(map.length + 1)) : attribute;
}
