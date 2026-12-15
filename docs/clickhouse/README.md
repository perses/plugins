---
tags:
    - datasource
---

# ClickHouse plugins

The ClickHouse package includes plugins that run SQL against [ClickHouse](https://clickhouse.com) through its HTTP interface, so Perses can display the metrics, logs, traces and profiles stored in it. They read any table, and know the tables written by the [ClickHouse exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter/clickhouseexporter) of the OpenTelemetry Collector and by [ClickStack](https://clickhouse.com/docs/use-cases/observability/clickstack). The package also lists the alerts of ClickStack.

See [Writing queries](./queries.md) for the macros, the variables and the columns each query expects. The queries are written as SQL, or with a [query builder](./queries.md#query-builder) that suggests the tables, the columns and the values found in the datasource.

## Datasource (`ClickHouseDatasource`)

The ClickHouse datasource connects Perses to the HTTP interface of a ClickHouse server. It supports the [proxy](https://perses.dev/perses/docs/concepts/proxy/) feature of Perses, which is the recommended setup: the credentials of the ClickHouse user stay in a Perses Secret. Queries are sent as read-only, but only the grants of the ClickHouse user are a guarantee: connect with a read-only user.

The datasource can also:

- send ClickHouse settings with every query, e.g. `max_execution_time` to stop the queries running for too long;
- tell where its logs and traces are, and which columns hold the time, the line, the service and the trace ID of a log, when they are not the tables of the OpenTelemetry Collector. The explorer reads the logs around a log, the logs of a trace and the trace of a log from them, and trace queries read their spans from its traces table by default.

Every query carries a `log_comment` naming the feature that runs it, e.g. `perses:logs` or `perses:schema`: `system.query_log` tells the cost of each one.

See also technical docs related to this plugin:

- [Data model](./model.md#clickhousedatasource)
- [Dashboard-as-Code Go lib](./go-sdk/datasource.md)

## Time Series Query (`ClickHouseTimeSeriesQuery`)

The ClickHouse time series query runs a SQL query and reads its numeric columns as values and its other columns as labels splitting the rows into series. A query without a time column is a table. It also reads the histograms and the exemplars of the OpenTelemetry metric tables.

See also technical docs related to this plugin:

- [Writing time series queries](./queries.md#time-series-queries)
- [Data model](./model.md#clickhousetimeseriesquery)
- [Dashboard-as-Code Go lib](./go-sdk/timeseries-query.md)

## Log Query (`ClickHouseLogQuery`)

The ClickHouse log query runs a SQL query whose rows are logs: a time column, a line and labels. In the explorers, it also charts the volume of the logs over time, by level.

See also technical docs related to this plugin:

- [Writing log queries](./queries.md#log-queries)
- [Data model](./model.md#clickhouselogquery)
- [Dashboard-as-Code Go lib](./go-sdk/log-query.md)

## Trace Query (`ClickHouseTraceQuery`)

The ClickHouse trace query reads the traces stored in the OpenTelemetry schema. A trace ID displays the trace, and a SQL query returning spans searches their traces.

See also technical docs related to this plugin:

- [Writing trace queries](./queries.md#trace-queries)
- [Data model](./model.md#clickhousetracequery)
- [Dashboard-as-Code Go lib](./go-sdk/trace-query.md)

## Profile Query (`ClickHouseProfileQuery`)

The ClickHouse profile query builds a flame graph from the samples returned by a SQL query, such as the ones of the OpenTelemetry profiles table.

See also technical docs related to this plugin:

- [Writing profile queries](./queries.md#profile-queries)
- [Data model](./model.md#clickhouseprofilequery)
- [Dashboard-as-Code Go lib](./go-sdk/profile-query.md)

## Variable (`ClickHouseSQLVariable`)

The ClickHouse SQL variable lists the values of a dashboard variable with a SQL query.

See also technical docs related to this plugin:

- [Writing variable queries](./queries.md#variable-queries)
- [Data model](./model.md#clickhousesqlvariable)
- [Dashboard-as-Code Go lib](./go-sdk/variable.md)

## Annotation (`ClickHouseSQLAnnotation`)

The ClickHouse SQL annotation marks the events returned by a SQL query, such as deployments or alert notifications, on the charts of a dashboard.

See also technical docs related to this plugin:

- [Writing annotation queries](./queries.md#annotation-queries)
- [Data model](./model.md#clickhousesqlannotation)
- [Dashboard-as-Code Go lib](./go-sdk/annotation.md)

## Explorer (`ClickHouseExplorer`)

The ClickHouse explorer runs ad hoc queries from the Explore page of Perses, in one tab per kind of result:

- **Graph** and **Table**: time series queries, as a graph or as a table. The table shows the result as ClickHouse returns it: its columns in the order and with the names of the `SELECT`, and its rows in the order of the query. A click on the header of a column sorts the rows.
- **Logs**: log queries, under the volume of their logs over time. Beside the logs:
  - **Fields** lists the values of their fields, the most frequent first. A value is kept or left out of the logs by adding a filter to the queries, and a field splits the volume of the logs. The search button of a field filters on any of its values, suggesting all the ones of the logs, or on a value typed.
  - **Patterns** groups the lines of the logs by pattern, the parts that differ from one log to the next replaced by `<*>`. A pattern is kept or left out by adding a filter matching it to the queries.
  - **Hide fields and patterns** gives the logs the whole width. The browser remembers it.
  - Each log shows the logs written 30 s around it by its service, and the trace it was written in.

  Filters are written by the [query builder](./queries.md#query-builder): they are added to the queries it can write.
- **Traces**: trace searches, and the trace opened from a search or from its ID. A trace lists its logs. **Compare** tells what sets the slowest 10% of the spans of a search, or its spans in error, apart from its other spans: the values of their attributes that are more frequent among them, which can be added to the search as filters.
- **Profiles**: profile queries, as a flame graph.
- **Schema**: the databases, the tables, the columns and the values a datasource holds, to find what to query. See [Finding the tables and the columns](./queries.md#finding-the-tables-and-the-columns).

The log queries of ClickHouse also run in the log explorer, with the ones of the other datasources.

## ClickStack Datasource (`ClickStackDatasource`)

The ClickStack datasource connects Perses to the API of ClickStack (HyperDX). ClickStack only answers to the browsers of its own UI and requires an API key, so it is reached through the [proxy](https://perses.dev/perses/docs/concepts/proxy/) of Perses, with a Secret holding the key.

See also technical docs related to this plugin:

- [Data model](./model.md#clickstackdatasource)
- [Dashboard-as-Code Go lib](./go-sdk/clickstack-datasource.md)

## ClickStack Alerts Query (`ClickStackAlertsQuery`)

The ClickStack alerts query lists the alerts defined in ClickStack with their current state, to display them in an alert table. Its editor suggests the tags and the names of the alerts of the datasource.

See also technical docs related to this plugin:

- [Data model](./model.md#clickstackalertsquery)
- [Dashboard-as-Code Go lib](./go-sdk/clickstack-alerts-query.md)
