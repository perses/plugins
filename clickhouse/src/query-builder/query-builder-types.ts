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

/** The queries the builder writes: one per kind of ClickHouse query plugin. */
export type QueryBuilderKind = 'time-series' | 'logs' | 'traces' | 'profiles';

export const FILTER_OPERATORS = [
  '=',
  '!=',
  '<',
  '<=',
  '>',
  '>=',
  'in',
  'not in',
  'contains',
  'not contains',
  'matches',
  'not matches',
] as const;

/**
 * Comparison of a filter. `in` and `not in` take a list of values separated by commas, `contains` looks for a text
 * whatever its case, and `matches` and `not matches` take a regular expression.
 */
export type FilterOperator = (typeof FILTER_OPERATORS)[number];

export interface QueryBuilderFilter {
  /** Column, or expression such as `SpanAttributes['http.method']`, the filter compares. */
  column: string;
  operator: FilterOperator;
  /**
   * Value the column is compared with, written as a string literal in the query. A reference to a variable, e.g.
   * `$service`, matches every selected value of the variable.
   */
  value: string;
}

export const AGGREGATION_FUNCTIONS = [
  'count',
  'rate',
  'count_distinct',
  'sum',
  'avg',
  'min',
  'max',
  'p50',
  'p90',
  'p95',
  'p99',
] as const;

/** Function adding up the rows of an interval. `rate` is the number of rows per second. */
export type AggregationFunction = (typeof AGGREGATION_FUNCTIONS)[number];

/** needsNumbers reports whether an aggregation function reads numbers: counting values reads values of any type. */
export function needsNumbers(aggregation: AggregationFunction): boolean {
  return aggregation !== 'count' && aggregation !== 'rate' && aggregation !== 'count_distinct';
}

export interface QueryBuilderAggregation {
  function: AggregationFunction;
  /** Column, or expression such as `Duration / 1e6`, the function reads. Not used by `count` and `rate`. */
  column?: string;
  /** Name of the value column of the result. By default, it is made of the function and of the column. */
  alias?: string;
}

/**
 * State of the query builder, saved with a query so that the builder can edit it again. The `query` of the spec is
 * the statement the builder wrote from it: it is the one that runs.
 */
export interface ClickHouseQueryBuilderSpec {
  /** Table the query reads: `table`, or `database.table`. */
  table: string;
  /** Column, or expression, holding the time of the rows. The rows are filtered on the time range with it. */
  timeColumn?: string;
  /** Conditions the rows have to meet. Filters without a column or a value are ignored. */
  filters?: QueryBuilderFilter[];
  /**
   * Time series queries: `time_series`, the default, returns a point per interval, and `table` a single row per
   * group, over the whole time range.
   */
  format?: 'time_series' | 'table';
  /** Time series queries: values of the result. Defaults to the number of rows. */
  aggregations?: QueryBuilderAggregation[];
  /** Time series queries: columns, or expressions, the rows are grouped by. There is one series per group. */
  groupBy?: string[];
  /** Log queries: columns, or expressions, of the result. Defaults to every column of the table. */
  columns?: string[];
  /** Maximum number of rows: of logs, or of the groups of a table. */
  limit?: number;
  /**
   * Time series queries: the exemplar query of the spec is written by the builder. The exemplars are the rows with
   * the highest value of each interval, with their trace, such as the slowest spans for a percentile of a duration.
   */
  exemplars?: boolean;
}
