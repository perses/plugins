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

import type { ColumnInfo, Signal } from '../model/schema';
import { columnExpression, detectSignal, detectTimeColumn } from '../model/schema';
import type { ClickHouseQueryBuilderSpec, QueryBuilderFilter, QueryBuilderKind } from './query-builder-types';

/** Columns of the logs table of the OpenTelemetry Collector worth reading, when the table has them. */
const OTEL_LOG_COLUMNS = [
  'Timestamp',
  'Body',
  'SeverityText',
  'ServiceName',
  'TraceId',
  'SpanId',
  'LogAttributes',
  'ResourceAttributes',
];

/** The telemetry each kind of query reads: the tables holding it are listed first. */
export const KIND_SIGNALS: Record<QueryBuilderKind, Signal | undefined> = {
  'time-series': undefined,
  logs: 'logs',
  traces: 'traces',
  profiles: 'profiles',
};

export interface BuilderPresetOptions {
  /** Settings of the previous table that are kept: they do not depend on its columns. */
  format?: ClickHouseQueryBuilderSpec['format'];
  limit?: number;
}

/**
 * createBuilder returns the state of the query builder for a table that was just selected: its time column, and a
 * first query that makes sense for the telemetry the table holds. Filters without a value show the columns the rows
 * are usually filtered by: they are ignored until they get one.
 */
export function createBuilder(
  kind: QueryBuilderKind,
  table: string,
  columns: ColumnInfo[],
  options: BuilderPresetOptions = {},
): ClickHouseQueryBuilderSpec {
  const names = new Set(columns.map((column) => column.name));
  const signal = detectSignal(columns);
  const timeColumn = detectTimeColumn(columns);
  const emptyFilters = (...candidates: string[]): QueryBuilderFilter[] =>
    candidates.filter((name) => names.has(name)).map((column) => ({ column, operator: '=', value: '' }));

  const builder: ClickHouseQueryBuilderSpec = { table };
  if (timeColumn !== undefined) builder.timeColumn = columnExpression(timeColumn);
  if (options.limit !== undefined) builder.limit = options.limit;

  switch (kind) {
    case 'time-series': {
      if (options.format !== undefined) builder.format = options.format;
      if (signal === 'metrics') {
        // The value of a metric, once the metric is chosen.
        builder.filters = emptyFilters('MetricName');
        if (names.has('Value')) builder.aggregations = [{ function: 'avg', column: 'Value' }];
        if (names.has('ServiceName')) builder.groupBy = ['ServiceName'];
        break;
      }
      builder.aggregations = [{ function: 'count' }];
      if (signal === 'traces') builder.groupBy = ['ServiceName'];
      if (signal === 'logs' && names.has('SeverityText')) builder.groupBy = ['SeverityText'];
      break;
    }
    case 'logs': {
      if (signal === 'logs') {
        builder.columns = OTEL_LOG_COLUMNS.filter((name) => names.has(name));
        builder.filters = emptyFilters('ServiceName');
      }
      break;
    }
    case 'traces':
      builder.filters = emptyFilters('ServiceName');
      break;
    default:
      builder.filters = emptyFilters('ServiceName', 'SampleType');
      break;
  }
  if (builder.filters?.length === 0) delete builder.filters;
  return builder;
}
