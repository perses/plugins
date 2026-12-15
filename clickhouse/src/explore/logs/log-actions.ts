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

import type { LogEntry, QueryDefinition } from '@perses-dev/spec';

import type { ClickHouseDatasourceSelectValue } from '../../model/click-house-selectors';
import type { ColumnInfo } from '../../model/schema';
import { columnExpression, isMapType, mapKeyExpression } from '../../model/schema';
import { quoteString } from '../../model/sql';
import type { ClickHouseTelemetry } from '../../model/telemetry';
import type { ClickHouseLogQuerySpec } from '../../queries/click-house-log-query/click-house-log-query-types';
import { LOG_BODY_COLUMNS, LOG_LEVEL_COLUMNS } from '../../queries/click-house-log-query/logs';
import { buildQuery } from '../../query-builder/build-query';
import type { ClickHouseQueryBuilderSpec, QueryBuilderFilter } from '../../query-builder/query-builder-types';
import { TRACE_QUERY_KIND } from '../links';
import { builderOf as builderOfQuery, withFilter } from '../query-filters';

/** Events the rows of the logs table send, through the item actions of Perses. */
export const SHOW_CONTEXT_EVENT = 'clickhouse-explorer:show-context';
export const VIEW_TRACE_EVENT = 'clickhouse-explorer:view-trace';

/** How long before and after a log its context is read. */
export const CONTEXT_WINDOW_MS = 30_000;
const CONTEXT_LIMIT = 500;
// The label the logs get their level in when their query has no level column.
const LEVEL_LABEL = 'level';

/** builderOf returns the state of the builder of a log query: the saved one, or else the one its SQL reads into. */
export function builderOf(spec: Partial<ClickHouseLogQuerySpec>): ClickHouseQueryBuilderSpec | undefined {
  return builderOfQuery('logs', spec);
}

/**
 * fieldExpression returns the expression of the columns of a table a label of the logs was read from: a column, a
 * key of a map column (`LogAttributes.user.id` is `LogAttributes['user.id']`), or the level of the logs.
 */
export function fieldExpression(field: string, columns: ColumnInfo[]): string | undefined {
  if (columns.some((column) => column.name === field)) return columnExpression(field);
  const map = columns.find((column) => isMapType(column.type) && field.startsWith(`${column.name}.`));
  if (map) return mapKeyExpression(map.name, field.slice(map.name.length + 1));
  if (field === LEVEL_LABEL) {
    const level = columns.find((column) =>
      (LOG_LEVEL_COLUMNS as readonly string[]).includes(column.name.toLowerCase()),
    );
    return level && columnExpression(level.name);
  }
  return undefined;
}

/** bodyExpression returns the column holding the lines of the logs of a table. */
export function bodyExpression(columns: ColumnInfo[], telemetry: ClickHouseTelemetry): string | undefined {
  const body =
    columns.find((column) => column.name === telemetry.logs.bodyColumn) ??
    columns.find((column) => (LOG_BODY_COLUMNS as readonly string[]).includes(column.name.toLowerCase()));
  return body && columnExpression(body.name);
}

/**
 * withLogFilter returns a log query keeping only the logs that meet a filter, written by the builder, or undefined
 * when the builder can not write the query.
 */
export function withLogFilter(
  spec: ClickHouseLogQuerySpec,
  filter: QueryBuilderFilter,
): ClickHouseLogQuerySpec | undefined {
  return withFilter('logs', spec, filter);
}

/** Where the logs of a log query are: the table of its builder, or else the logs table of its datasource. */
export function logSource(
  spec: Partial<ClickHouseLogQuerySpec> | undefined,
  telemetry: ClickHouseTelemetry,
): { table: string; timeColumn: string } {
  const builder = spec && builderOf(spec);
  return builder?.timeColumn
    ? { table: builder.table, timeColumn: builder.timeColumn }
    : { table: telemetry.logs.table, timeColumn: telemetry.logs.timeColumn };
}

/** contextQuery returns the statement reading the logs written around a log, by its service when it has one. */
export function contextQuery(
  entry: LogEntry,
  source: { table: string; timeColumn: string },
  telemetry: ClickHouseTelemetry,
): string {
  const timeMs = Math.round(entry.timestamp * 1000);
  const service = entry.labels[telemetry.logs.serviceColumn];
  const time = source.timeColumn;
  return [
    `SELECT * FROM ${source.table}`,
    `WHERE ${time} >= fromUnixTimestamp64Milli(${timeMs - CONTEXT_WINDOW_MS})`,
    `  AND ${time} <= fromUnixTimestamp64Milli(${timeMs + CONTEXT_WINDOW_MS})`,
    ...(service ? [`  AND ${columnExpression(telemetry.logs.serviceColumn)} = ${quoteString(service)}`] : []),
    `ORDER BY ${time}`,
    `LIMIT ${CONTEXT_LIMIT}`,
  ].join('\n');
}

/** traceIdOf returns the ID of the trace a log was written in, when it has one. */
export function traceIdOf(entry: LogEntry, telemetry: ClickHouseTelemetry): string | undefined {
  const { labels } = entry;
  return labels[telemetry.logs.traceIdColumn] || labels.TraceId || labels.trace_id || labels.traceId || undefined;
}

/** traceQuery returns the trace query displaying a trace. */
export function traceQuery(
  traceId: string,
  telemetry: ClickHouseTelemetry,
  datasource: ClickHouseDatasourceSelectValue | undefined,
): QueryDefinition {
  return {
    kind: 'TraceQuery',
    spec: {
      plugin: {
        kind: TRACE_QUERY_KIND,
        spec: { ...(datasource !== undefined && { datasource }), table: telemetry.traces.table, query: traceId },
      },
    },
  };
}

/** traceLogsQuery returns the log query listing the logs written in a trace. */
export function traceLogsQuery(
  traceId: string,
  telemetry: ClickHouseTelemetry,
  datasource: ClickHouseDatasourceSelectValue | undefined,
): QueryDefinition {
  const { table, timeColumn, traceIdColumn } = telemetry.logs;
  const builder: ClickHouseQueryBuilderSpec = {
    table,
    timeColumn,
    filters: [{ column: columnExpression(traceIdColumn), operator: '=', value: traceId }],
  };
  return {
    kind: 'LogQuery',
    spec: {
      plugin: {
        kind: 'ClickHouseLogQuery',
        spec: { ...(datasource !== undefined && { datasource }), query: buildQuery('logs', builder), builder },
      },
    },
  };
}

/** readEventEntry returns the log an item action of the logs table was run on. */
export function readEventEntry(event: Event): LogEntry | undefined {
  const detail: unknown = (event as CustomEvent).detail;
  try {
    const body = typeof detail === 'string' ? JSON.parse(detail) : detail;
    const entry = (body as { data?: Partial<LogEntry> } | undefined)?.data;
    if (typeof entry?.timestamp !== 'number' || typeof entry.line !== 'string') return undefined;
    return { timestamp: entry.timestamp, line: entry.line, labels: entry.labels ?? {} };
  } catch {
    return undefined;
  }
}
