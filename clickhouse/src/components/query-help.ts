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

/**
 * What a query is written for. It tells what the query has to return: a time series query read as a table, or a
 * trace query naming a trace, are not written like the other ones.
 */
export type QueryHelpKind =
  | 'time-series'
  | 'exemplars'
  | 'table'
  | 'logs'
  | 'trace'
  | 'trace-search'
  | 'profiles'
  | 'variable'
  | 'annotation';

export interface QueryExample {
  title: string;
  query: string;
}

export interface QueryHelpContent {
  /** What a query of this kind returns. */
  summary: string;
  examples: QueryExample[];
}

export interface MacroHelp {
  macro: string;
  description: string;
}

/** The macros of the queries: the time range and the interval come from the dashboard. */
export const MACROS: MacroHelp[] = [
  { macro: '$__timeFilter(column)', description: 'column >= <start> AND column <= <end>, with second precision' },
  { macro: '$__timeFilter_ms(column)', description: 'the same, with millisecond precision' },
  { macro: '$__timeInterval(column)', description: 'start of the interval the time of the column is in' },
  { macro: '$__interval_s', description: 'interval between two points, in seconds' },
  { macro: '$__fromTime, $__toTime', description: 'start and end of the time range, as DateTime' },
  {
    macro: '$__conditionalAll(condition, $variable)',
    description: 'the condition, or 1=1 when "All" is selected',
  },
  {
    macro: '${variable:sqlstring}',
    description: 'the quoted values of a variable, e.g. ServiceName IN (${service:sqlstring})',
  },
];

const TRACE_SEARCH_EXAMPLES: QueryExample[] = [
  {
    title: 'Traces with a slow or failed request of a service',
    query: `SELECT TraceId, Timestamp
FROM otel_traces
WHERE $__timeFilter(Timestamp)
  AND ServiceName = 'checkout'
  AND (StatusCode = 'Error' OR Duration > 1e9)`,
  },
  {
    title: 'Traces calling an HTTP route',
    query: `SELECT TraceId, Timestamp
FROM otel_traces
WHERE $__timeFilter(Timestamp)
  AND SpanAttributes['http.route'] = '/api/cart'`,
  },
];

/** What the queries of each kind return, with queries of the OpenTelemetry tables to start from. */
export const QUERY_HELP: Record<QueryHelpKind, QueryHelpContent> = {
  'time-series': {
    summary:
      'A time series query returns a "time" column and numeric columns for the values. Its other columns are labels: there is one series per value of these columns.',
    examples: [
      {
        title: 'Requests per second of each service, from the traces',
        query: `SELECT
  $__timeInterval(Timestamp) AS time,
  ServiceName,
  count() / $__interval_s AS rps
FROM otel_traces
WHERE $__timeFilter(Timestamp) AND SpanKind = 'Server'
GROUP BY time, ServiceName
ORDER BY time`,
      },
      {
        title: 'A gauge metric, split by one of its attributes',
        query: `SELECT
  $__timeInterval(TimeUnix) AS time,
  Attributes['state'] AS state,
  avg(Value) AS value
FROM otel_metrics_gauge
WHERE $__timeFilter(TimeUnix) AND MetricName = 'system.memory.utilization'
GROUP BY time, state
ORDER BY time`,
      },
    ],
  },
  exemplars: {
    summary:
      'An exemplar query returns a time column, a "value" column, the label columns of the series each exemplar belongs to, and the labels of the exemplars, such as "trace_id".',
    examples: [
      {
        title: 'The slowest requests of each service, with their trace',
        query: `SELECT Timestamp AS time, Duration / 1e6 AS value, ServiceName, TraceId AS trace_id, SpanId AS span_id
FROM otel_traces
WHERE $__timeFilter(Timestamp) AND SpanKind = 'Server'
ORDER BY Duration DESC
LIMIT 100`,
      },
    ],
  },
  table: {
    summary:
      'A query without a time column is a table: each row of its result is a row of the table, with its numeric columns as values and its other columns as labels.',
    examples: [
      {
        title: 'Number of spans and latency of the busiest services',
        query: `SELECT ServiceName, count() AS spans, quantile(0.95)(Duration) / 1e6 AS p95_ms
FROM otel_traces
WHERE $__timeFilter(Timestamp)
GROUP BY ServiceName
ORDER BY spans DESC
LIMIT 10`,
      },
      {
        title: 'Number of logs of each service, by severity',
        query: `SELECT ServiceName, SeverityText, count() AS logs
FROM otel_logs
WHERE $__timeFilter(Timestamp)
GROUP BY ServiceName, SeverityText
ORDER BY logs DESC`,
      },
    ],
  },
  logs: {
    summary:
      'A log query returns a time column ("Timestamp", "timestamp" or "time") and the line of the logs in a "Body", "message" or "line" column. Its other columns are the labels of the logs.',
    examples: [
      {
        title: 'Logs of the selected services',
        query: `SELECT Timestamp, Body, SeverityText, ServiceName, TraceId, LogAttributes, ResourceAttributes
FROM otel_logs
WHERE $__timeFilter(Timestamp) AND ServiceName IN (\${service:sqlstring})
ORDER BY Timestamp DESC
LIMIT 1000`,
      },
      {
        title: 'Errors mentioning a text',
        query: `SELECT Timestamp, Body, SeverityText, ServiceName, TraceId
FROM otel_logs
WHERE $__timeFilter(Timestamp) AND SeverityNumber >= 17 AND Body ILIKE '%timeout%'
ORDER BY Timestamp DESC
LIMIT 1000`,
      },
    ],
  },
  trace: {
    summary:
      'A trace ID, or a variable holding one, displays the trace: its spans are read from the trace table, whatever the time range. To search for traces instead, write a query returning the "TraceId" and the "Timestamp" of spans.',
    examples: TRACE_SEARCH_EXAMPLES,
  },
  'trace-search': {
    summary:
      'A trace search returns the "TraceId" and the "Timestamp" of the spans to search for: their traces are listed, the most recent ones first. Enter a trace ID instead, or a variable holding one, to display a trace.',
    examples: TRACE_SEARCH_EXAMPLES,
  },
  profiles: {
    summary:
      'A profile query returns one row per sample, with a "stack" column: the array of the frames of the sample, from the leaf to the root. Optional columns: "value" (1 by default), "time" (for the timeline), "unit" and "name".',
    examples: [
      {
        title: 'CPU samples of a service, from the OpenTelemetry profiles',
        query: `SELECT
  Timestamp AS time,
  arrayMap((name, file) -> if(name != '', name, file), FunctionNames, MappingFileNames) AS stack,
  length(TimestampsUnixNano) AS value,
  SampleType AS name,
  SampleUnit AS unit
FROM otel_profiles
WHERE $__timeFilter(Timestamp) AND SampleType = 'samples' AND ServiceName = 'checkout'`,
      },
    ],
  },
  variable: {
    summary:
      'A variable query returns the values of the variable in a "value" column, or else in its first column. An optional "label" column holds the text displayed for each value.',
    examples: [
      {
        title: 'Services sending traces',
        query: `SELECT DISTINCT ServiceName FROM otel_traces WHERE $__timeFilter(Timestamp) ORDER BY ServiceName`,
      },
      {
        title: 'Values depending on another variable',
        query: `SELECT DISTINCT SpanName AS value
FROM otel_traces
WHERE $__timeFilter(Timestamp) AND ServiceName IN (\${service:sqlstring})`,
      },
    ],
  },
  annotation: {
    summary:
      'An annotation query returns one row per annotation, with a "time" column, or "start" and "end" columns for a time span. Optional columns: "title" and "legend". Its other columns are the tags of the annotation.',
    examples: [
      {
        title: 'Errors logged by the services',
        query: `SELECT Timestamp AS time, Body AS title, ServiceName
FROM otel_logs
WHERE $__timeFilter(Timestamp) AND SeverityNumber >= 17
ORDER BY Timestamp
LIMIT 100`,
      },
    ],
  },
};

/** What the query builder writes for each kind of query. */
export const BUILDER_HELP: Partial<Record<QueryHelpKind, string>> = {
  'time-series':
    'The builder computes the values over each interval of the time range: there is one series per group. A value is written as it is typed; use $variable to match the selected values of a dashboard variable.',
  table:
    'The builder computes the values over the whole time range: there is one row per group. A value is written as it is typed; use $variable to match the selected values of a dashboard variable.',
  logs: 'The builder reads the rows of the table as logs, the most recent ones first. A value is written as it is typed; use $variable to match the selected values of a dashboard variable.',
  'trace-search':
    'The builder searches for the traces having a span that meets every filter. To display a trace from its ID, switch to SQL and enter the ID.',
  profiles:
    'The builder reads the samples of the OpenTelemetry profiles meeting every filter: filter on a service and on a sample type.',
};
