# Writing ClickHouse queries

Every ClickHouse plugin runs a SQL statement. This page describes what the plugins add to SQL, the macros and the variables, and the columns each plugin expects. The [query builder](#query-builder) of the query editors writes the statement from a few choices, and the [schema tab](#finding-the-tables-and-the-columns) of the explorer shows the tables and the columns to query.

## How queries are run

- A query is a single `SELECT` statement, sent to the HTTP interface of ClickHouse as read-only.
- The plugins choose the format of the results: a final `FORMAT` clause is ignored.
- Table names without a database are read from the database of the [datasource](./model.md#clickhousedatasource), which is `default` unless the datasource names another one.
- At most 100 000 rows are read. A panel warns when the result of its query was cut.
- The error of a failed query is the one of ClickHouse.
- A query carries a `log_comment` naming the feature that runs it, e.g. `perses:time-series`, `perses:logs` or `perses:schema`, so that `system.query_log` tells their cost. ClickHouse settings can be added to every query of a [datasource](./model.md#clickhousedatasource), e.g. `max_execution_time`.

## Finding the tables and the columns

The **Schema** tab of the ClickHouse explorer, in the Explore page of Perses, browses what a datasource holds:

- The databases and their tables, with their engine, their number of rows and their size.
- The columns of a table, with their type and whether they are part of its sorting or partition key. A column unfolds to list its most frequent values. A `Map` column, such as the attributes of the OpenTelemetry tables, lists its keys, and a key the values found for it.
- The most recent rows of a table.

The values and the rows are read from the time range of the explorer when the table has a `DateTime` column. Values are counted on the first 100 000 rows of the time range, so that browsing a large table stays fast: they are the usual values, not all of them. When ClickStack counts the values of the columns of a table in a rollup table, such as `otel_logs_kv_rollup_15m`, they are read from it instead.

The buttons above the columns open the other tabs of the explorer with a first query on the table, written by the query builder: a trace search, the rows as logs, a graph over time or a table.

Only the tables the ClickHouse user of the datasource may read are listed: they come from `system.tables` and `system.columns`.

The query editors suggest the same names while a query is typed. Ctrl+Space shows the suggestions at any point of a statement:

- A **Format** button lays out a statement written as SQL as the builder writes it: a line per clause and per condition, its macros, variables and comments kept.
- The SQL editors suggest the tables after `FROM` and `JOIN`, the keys of a `Map` column after `column['`, the macros and the variables of the dashboard after `$`, and otherwise the columns of the tables the statement reads, the SQL keywords and the usual functions.
- The trace table suggests the tables of the datasource, the ones holding spans first. The series name format suggests `{{label}}` for the label columns of the query, and the min step the usual intervals and the variables of the dashboard.
- The fields of the [query builder](#query-builder) suggest the tables, the columns, the keys and the values of the datasource.

## Query builder

The editors of the time series, log, trace and profile queries write their statement either as **SQL** or with the **Builder**: a button above the query switches between them. A new query starts in the builder, on the OpenTelemetry table of the query when the datasource has one: the builder is optional. It writes plain SQL, displayed under it: switching to SQL keeps this statement, which can then be edited by hand.

Switching back to the builder reads the SQL into the builder when the builder can write a query with the same table, conditions, values and groups. The query it writes may differ in its spaces, in the names and the order of its columns, and in the clauses it always writes: the sorting of the rows, and the limit of the logs. A message then offers to restore the SQL. When the builder can not write the query, for example a join, a subquery, conditions joined with `OR`, or a value computed from several functions, the editor stays on SQL and tells why: a new query can still be started in the builder.

The builder suggests what it finds in the datasource, the OpenTelemetry tables first, and accepts any expression. Each field suggests what the rows meeting the filters above it hold:

| Field       | Queries      | Description                                                                                                                                                                                                                                                |
|-------------|--------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Table       | All          | The table to read: `table`, or `database.table` outside of the database of the datasource. Selecting a table sets the query that suits its columns.                                                                                                        |
| Time column | All          | The date/time column the rows are filtered on the time range with. It is found in the columns of the table. Without it, the rows are read whatever the time range, except for a trace search, which filters on `Timestamp`.                                |
| Format      | Time series  | **Time series** computes the values over each interval of the time range. **Table** computes them over the whole time range, for the stat, gauge, bar and table panels. The Graph tab of the explorer only offers it to bring a table back to time series. |
| Filters     | All          | The conditions the rows have to meet: a column, an operator and a value. The fields below the filters suggest what the rows meeting them hold.                                                                                                             |
| Values      | Time series  | What is computed from the rows: count, rate (rows per second), count distinct, sum, average, min, max and percentiles of a column or of an expression, such as `Duration / 1e6`. A value can be given a name.                                              |
| Group by    | Time series  | The columns the rows are grouped by: there is one series, or one row, per group. A column that is not a text is grouped as a text, with `toString(column)`: a time series query reads its numeric columns as values.                                       |
| Columns     | Logs         | The columns of the logs. By default, every column of the table.                                                                                                                                                                                            |
| Limit       | Logs, tables | The maximum number of logs, 1000 by default, or of rows of a table.                                                                                                                                                                                        |

A column is a column of the table, a key of one of its `Map` columns, as in `SpanAttributes['http.method']`, or any expression. The keys and the values are suggested from a sample of the rows of the time range that meet the filters above the field: once a filter selects a metric, or a service, the attributes and the values suggested are the ones of this metric, or of this service. A filter on a variable is not taken into account for the suggestions.

- The values of a filter are suggested with the variables of the dashboard.
- A sum, an average, a min, a max or a percentile suggests the numeric columns and the keys holding numbers. A key of a map of texts, like the attributes of OpenTelemetry, is converted to a number, as in `toFloat64OrNull(SpanAttributes['http.response.status_code'])`.
- Group by suggests the texts with few values first, such as `ServiceName`, then the attributes of the rows, then the ones of their resource and scope. Times, and the measures of the metric tables, make no groups.

The value of a filter is written as a string literal, whatever the type of its column: ClickHouse compares numbers and dates with string literals. A value that is a variable, such as `$service`, matches every selected value of the variable: with `=`, the filter is skipped when all the values are selected, with [`$__conditionalAll`](#time-range-and-interval). The `in` and `not in` operators take several values, separated by commas, `contains` looks for a text whatever its case, and `matches` and `not matches` take a [regular expression](https://clickhouse.com/docs/sql-reference/functions/string-search-functions#match).

For example, the rate and the latency of the requests of the selected services, by HTTP method:

- Table `otel_traces`, time column `Timestamp`, format **Time series**
- Values: **Rate**, and **P95** of `Duration / 1e6` named `p95_ms`
- Group by: `ServiceName` and `SpanAttributes['http.method']`
- Filters: `SpanKind` `=` `Server`, and `ServiceName` `=` `$service`

```sql
SELECT
  $__timeInterval(Timestamp) AS time,
  ServiceName,
  SpanAttributes['http.method'] AS `http.method`,
  count() / $__interval_s AS rate,
  quantile(0.95)(Duration / 1e6) AS p95_ms
FROM otel_traces
WHERE $__timeFilter(Timestamp)
  AND SpanKind = 'Server'
  AND $__conditionalAll(ServiceName IN (${service:sqlstring}), $service)
GROUP BY time, ServiceName, `http.method`
ORDER BY time
```

**Show exemplars** makes the builder write the exemplar query of a time series query too: for each interval, the two rows with the highest value of its first value computed from a column, such as the slowest spans for the P95 of `Duration / 1e6`, at most 300, drawn on their series with a link to their trace. The table has to have the `TraceId` and `SpanId` columns of the OpenTelemetry traces. For the query above:

```sql
SELECT
  Timestamp AS time,
  ServiceName,
  SpanAttributes['http.method'] AS `http.method`,
  Duration / 1e6 AS value,
  'p95_ms' AS __name__,
  TraceId AS trace_id,
  SpanId AS span_id
FROM otel_traces
WHERE $__timeFilter(Timestamp)
  AND SpanKind = 'Server'
  AND $__conditionalAll(ServiceName IN (${service:sqlstring}), $service)
ORDER BY value DESC
LIMIT 2 BY $__timeInterval(Timestamp)
LIMIT 300
```

The builder covers the common queries. Write SQL for the other ones: the rate of a counter metric, histograms, joins, or a trace read from its ID.

The state of the builder is saved with the query, in the [`builder`](./model.md#query-builder) field of its spec, so that a saved query opens in the builder again.

## Time range and interval

Macros give a query the time range of the dashboard and an interval suited to it. Their names and their results follow the ClickHouse datasource of Grafana.

| Macro                                       | Replaced by                                                                                                                  |
|---------------------------------------------|------------------------------------------------------------------------------------------------------------------------------|
| `$__timeFilter(column)`                     | `(column >= toDateTime(<start>) AND column <= toDateTime(<end>))`, to the second                                             |
| `$__timeFilter_ms(column)`                  | The same condition, to the millisecond                                                                                       |
| `$__dateFilter(column)`                     | The same condition on a `Date` column                                                                                        |
| `$__dateTimeFilter(dateColumn, timeColumn)` | The conditions on a `Date` column, widened by a day on each side, and on a `DateTime` column, for tables partitioned by date |
| `$__timeInterval(column)`                   | `toStartOfInterval(toDateTime(column), INTERVAL <interval> second)`                                                          |
| `$__timeInterval_ms(column)`                | `toStartOfInterval(toDateTime64(column, 3), INTERVAL <interval> millisecond)`                                                |
| `$__interval_s`, `$__interval_ms`           | The interval, in seconds or in milliseconds                                                                                  |
| `$__fromTime`, `$__toTime`                  | The start and the end of the time range, as `DateTime`                                                                       |
| `$__fromTime_ms`, `$__toTime_ms`            | The start and the end of the time range, as `DateTime64(3)`                                                                  |
| `$__conditionalAll(condition, $variable)`   | The condition, or `1=1` when "All" is selected for the variable                                                              |

The interval is a round duration, from 1 second to 30 days. For a time series query it is at least the interval between two points the panel can draw, which depends on the width of the panel. For the other queries it splits the time range in about 300 intervals.

```sql
SELECT
  $__timeInterval(Timestamp) AS time,
  ServiceName,
  count() / $__interval_s AS rps
FROM otel_traces
WHERE $__timeFilter(Timestamp) AND SpanKind = 'Server'
GROUP BY time, ServiceName
ORDER BY time
```

The `{start}` and `{end}` placeholders are also replaced by the time range, as `YYYY-MM-DD hh:mm:ss` in UTC: `WHERE Timestamp BETWEEN '{start}' AND '{end}'`.

Macros are not replaced in comments. Inside a string, only the ones without arguments are: `'$__interval_s'` is, `'%$__timeFilter%'` is not.

### Min step

A time series query can set a **min step**, the lower bound of its interval: a duration such as `1m`, or a variable holding one.

A wide panel on a short time range asks for an interval of a few seconds. When the data is written less often, by sources that do not write at the same time, an interval only holds the points of some of the sources: an aggregate over the sources is wrong, and a chart draws gaps between the points. Set the min step to the interval the data is written at.

## Variables

Queries can use the variables of the dashboard: `$name`, `${name}` or `${name:format}`, with the [interpolation formats](https://perses.dev/perses/docs/concepts/variable/#using-variables) of Perses.

Use the `sqlstring` format wherever a value is a string. It quotes each value as a ClickHouse string literal, and separates several values with commas:

```sql
WHERE ServiceName IN (${service:sqlstring})
```

A variable with "All" selected holds every value. To drop the condition instead of listing them all, wrap it in `$__conditionalAll`:

```sql
WHERE $__conditionalAll(ServiceName IN (${service:sqlstring}), $service)
```

Variables are not replaced in comments: a value could end the comment.

## Time series queries

The columns of the result tell what the rows are:

- The **time** of a row is its column named `time`, `timestamp` or `TimeUnix`, whatever the case, or else its first `Date` or `DateTime` column.
- **Values** are the numeric columns: integers, floats, decimals and booleans.
- **Labels** are all the other columns. The rows are split in one series per combination of their values. A `Map`, `Tuple` or `JSON` column gives one label per key, named `<column>.<key>`. Array columns are ignored.

A series is named after its labels, as `{ServiceName="checkout"}`. Without label columns it is named after its value column. With several value columns it is named after both, as `p95{ServiceName="checkout"}`, and the name of its value column is its `__name__` label. Set the **series name format** of the query to choose the names: `{{ServiceName}}` is replaced by the value of the label.

A query returns at most 1 000 series.

### Interval of the points

Charts draw the points of a series at regular intervals, and join the ones that follow each other. This interval is worked out from the rows of the query:

- When most rows of a series are at about the same interval, it is this interval. A metric written every minute is drawn as a line, even by a query grouping its rows by a shorter interval, and so are the months of a year.
- Otherwise it is the longest interval all the rows are on. A series with more holes than rows keeps its rows where they are, and is drawn with gaps.

Rows that are not at regular intervals, such as the rows of a table of events, are drawn at the closest place a chart has for them. When several rows of a series are too close to each other to be drawn, only the last one is, and the panel warns about it: aggregate the rows over time.

### Gaps

ClickHouse returns no row for an interval without data, which a chart draws as a gap. To get a zero instead, ask ClickHouse to fill the intervals. Order by the label columns first: each series is then filled on its own.

```sql
SELECT $__timeInterval(Timestamp) AS time, ServiceName, count() AS errors
FROM otel_traces
WHERE $__timeFilter(Timestamp) AND StatusCode = 'Error'
GROUP BY time, ServiceName
ORDER BY ServiceName, time WITH FILL STEP $__interval_s
```

### Tables

A query without a time column is a table: each row is a series of one point, at the end of the time range, even when the labels of two rows are the same, and the series keep the order of the rows. Use it for the stat, gauge, bar and table panels.

```sql
SELECT ServiceName, count() AS spans, quantile(0.95)(Duration) / 1e6 AS p95_ms
FROM otel_traces
WHERE $__timeFilter(Timestamp)
GROUP BY ServiceName
ORDER BY spans DESC
LIMIT 10
```

In a table panel, each series is a row with the labels of the series and its value. To get one column per value column of the query:

- When the rows have a single label column, as above, add the `PivotByLabel` transform to the panel, with `__name__` as column label and the label column, here `ServiceName`, as row field.
- Otherwise, use one query per value column and the `MergeSeries` transform.

### OpenTelemetry metrics

The rows of the metric tables of the ClickHouse exporter can be read as they are. The names of the service and of the metric, and the resource, scope and data point attributes, are the labels of the series.

```sql
SELECT * FROM otel_metrics_gauge
WHERE $__timeFilter(TimeUnix) AND MetricName = 'system.memory.utilization'
```

Most often a query aggregates them:

```sql
SELECT
  $__timeInterval(TimeUnix) AS time,
  Attributes['state'] AS state,
  avg(Value) AS value
FROM otel_metrics_gauge
WHERE $__timeFilter(TimeUnix) AND MetricName = 'system.memory.utilization'
GROUP BY time, state
ORDER BY time
```

A metric has a point every time it is exported, every minute by default. Set the [min step](#min-step) of the query to this interval when the points of the metric come from several sources, such as the instances of a service.

OpenTelemetry sums are usually cumulative. Their rate is the increase of each series since its previous point, divided by the time between the two. Dividing by the interval would be wrong when the metric is exported less often:

```sql
SELECT time, ServiceName, sum(rate) AS value
FROM (
  SELECT
    $__timeInterval(TimeUnix) AS time,
    ServiceName,
    Attributes,
    max(Value) AS last,
    lagInFrame(last, 1, last) OVER series AS previous,
    lagInFrame(time, 1, time) OVER series AS previousTime,
    greatest(last - previous, 0) / greatest(dateDiff('second', previousTime, time), 1) AS rate
  FROM otel_metrics_sum
  WHERE $__timeFilter(TimeUnix) AND MetricName = 'traces.span.metrics.calls'
  GROUP BY time, ServiceName, Attributes
  WINDOW series AS (PARTITION BY ServiceName, Attributes ORDER BY time)
)
GROUP BY time, ServiceName
ORDER BY time
```

### Histograms

A result with the histogram columns of OpenTelemetry returns histograms, which the heat map and histogram panels display:

- `BucketCounts` and `ExplicitBounds` for an explicit bucket histogram.
- `Scale`, `ZeroCount`, `PositiveOffset`, `PositiveBucketCounts`, `NegativeOffset` and `NegativeBucketCounts` for an exponential histogram.
- `Count` and `Sum`, optional, for both.

The histograms of OpenTelemetry are usually cumulative. This query returns the buckets of each interval, for a heat map:

```sql
SELECT time, sumForEach(delta) AS BucketCounts, any(bounds) AS ExplicitBounds
FROM (
  SELECT
    time,
    bounds,
    arrayMap((count, previous) -> toUInt64(greatest(toInt64(count) - toInt64(previous), 0)),
      counts, lagInFrame(counts, 1, counts) OVER (PARTITION BY ServiceName, Attributes ORDER BY time)) AS delta
  FROM (
    SELECT
      $__timeInterval(TimeUnix) AS time,
      ServiceName,
      Attributes,
      argMax(BucketCounts, TimeUnix) AS counts,
      any(ExplicitBounds) AS bounds
    FROM otel_metrics_histogram
    WHERE $__timeFilter(TimeUnix) AND MetricName = 'traces.span.metrics.duration'
    GROUP BY time, ServiceName, Attributes
  )
)
GROUP BY time
ORDER BY time
```

### Exemplars

Exemplars are read from two places:

- The exemplar columns of the OpenTelemetry metric tables, when the query returns them: `Exemplars.TimeUnix`, `Exemplars.Value`, `Exemplars.TraceId`, `Exemplars.SpanId` and `Exemplars.FilteredAttributes`.
- The **exemplar query** of the time series query. Each of its rows is an exemplar: a time column, a `value` column, the label columns of the series it belongs to, and any other column as a label of the exemplar. When the query returns several value columns, the exemplars belong to the series of the first one: return the name of another one in a `__name__` column to attach them to its series.

```sql
SELECT Timestamp AS time, Duration / 1e6 AS value, ServiceName, TraceId AS trace_id, SpanId AS span_id
FROM otel_traces
WHERE $__timeFilter(Timestamp) AND SpanKind = 'Server'
ORDER BY Duration DESC
LIMIT 100
```

## Log queries

Each row is a log:

- Its **time** is its column named `Timestamp`, `log_time` or `time`, whatever the case, or else its first `Date` or `DateTime` column.
- Its **line** is its column named `Body`, `message`, `msg`, `line` or `log`. A log without a line, such as an OpenTelemetry event, is described by its labels.
- Its **labels** are its other columns. A `Map` column gives one label per key, named `<column>.<key>`. Empty values are left out.
- Its **level**, which colors it, is its `level` label. When the query does not return one, it is taken from the `SeverityText` column, or else from the `SeverityNumber` column.

```sql
SELECT Timestamp, Body, SeverityText, ServiceName, TraceId, LogAttributes
FROM otel_logs
WHERE $__timeFilter(Timestamp) AND ServiceName IN (${service:sqlstring})
ORDER BY Timestamp DESC
LIMIT 1000
```

In the log explorer and in the Logs tab of the ClickHouse explorer, the volume of the logs is charted above them. It counts, by interval and by level, all the logs matching the query, whatever its `ORDER BY` and `LIMIT` clauses. It is not charted for a query that does not select its time column by name, or that uses `UNION` or `LIMIT BY`.

## Trace queries

Traces are read from a table in the schema of the ClickHouse exporter of the OpenTelemetry Collector, which is also the schema of ClickStack: `otel_traces` by default, or the **trace table** of the query.

The query is either:

- A **trace ID**, or a variable holding one. It returns the trace, for the Gantt chart. The trace is looked for whatever the time range of the dashboard.
- A **search**: a SQL query returning the `TraceId` and `Timestamp` columns of the spans to search for. It returns the traces of these spans, the most recent ones first, for the trace table and the scatter chart. Each trace is summarized from all its spans, not only the ones the query returns.

```sql
SELECT TraceId, Timestamp
FROM otel_traces
WHERE $__timeFilter(Timestamp)
  AND ServiceName = 'checkout'
  AND (StatusCode = 'Error' OR Duration > 1e9)
```

A search returns 20 traces by default: change the **limit** of the query for more.

To open a trace from a trace table, link the table to a dashboard with a text variable and a Gantt chart whose query is the variable, as `$traceId`.

## Profile queries

A profile query returns one row per sample, or group of samples:

- `stack`, required: the array of the frames of the sample, from the leaf to the root, as in the OpenTelemetry profiles.
- `value`: the value of the sample. Without this column, each row counts for 1.
- `time`: the time of the sample, for the timeline above the flame graph.
- `name` and `unit`: the name and the unit of the values, such as `nanoseconds`, `bytes` or `count`.

ClickHouse adds the samples up by stack and by interval: only the flame graph and the timeline are sent to the browser.

```sql
SELECT
  Timestamp AS time,
  arrayMap((name, file) -> if(name != '', name, file), FunctionNames, MappingFileNames) AS stack,
  length(TimestampsUnixNano) AS value,
  SampleType AS name,
  SampleUnit AS unit
FROM otel_profiles
WHERE $__timeFilter(Timestamp) AND SampleType = 'samples' AND ServiceName = 'checkout'
```

A query can build its own stacks. This one shows the function on CPU under its service:

```sql
SELECT
  [if(FunctionNames[1] != '', FunctionNames[1], MappingFileNames[1]), ServiceName] AS stack,
  length(TimestampsUnixNano) AS value
FROM otel_profiles
WHERE $__timeFilter(Timestamp) AND SampleType = 'samples'
```

!!! note
    Perses does not give the variables of the dashboard to profile queries yet. A profile query can use the macros, but not variables.

## Variable queries

The values of the variable are the `value` column of the result, or else its first column. An optional `label` column holds the text displayed for each value. Empty and repeated values are left out.

```sql
SELECT DISTINCT SpanName AS value
FROM otel_traces
WHERE $__timeFilter(Timestamp) AND ServiceName IN (${service:sqlstring})
ORDER BY value
```

## Annotation queries

Each row is an annotation:

- Its **time** is its column named `start`, `time` or `timestamp`, or else its first `Date` or `DateTime` column.
- An `end` column makes it a time span.
- The `title` and `legend` columns are its texts.
- Its other columns are its tags.

```sql
SELECT Timestamp AS time, Body AS title, ServiceName
FROM otel_logs
WHERE $__timeFilter(Timestamp) AND SeverityNumber >= 17
ORDER BY Timestamp
LIMIT 100
```
