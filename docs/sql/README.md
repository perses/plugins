---
tags:
    - datasource
---

# SQL plugins

The SQL package includes plugins that query PostgreSQL, MySQL and MariaDB, so Perses dashboards can chart and list the
rows of a `SELECT` statement. The Perses server connects to the database and runs the queries read-only.

## Datasource (`SQLDatasource`)

The SQL datasource connects Perses to a database through the SQL
[proxy](https://perses.dev/perses/docs/concepts/proxy/) of Perses, so the credentials stay in a Perses Secret. Use a
database user that may only read what the dashboards need.

See also technical docs related to this plugin:

- [Data model](./model.md#sqldatasource)

## Time Series Query (`SQLTimeSeriesQuery`)

The SQL time series query runs a query that returns a time column. Every numeric column becomes a series and every text
or boolean column is a label that splits them. Use the `$__timeFilter(column)` macro to filter on the dashboard time
range.

See also technical docs related to this plugin:

- [Data model](./model.md#sqltimeseriesquery)

## Explorer (`SQLExplorer`)

The SQL explorer runs SQL time series queries outside of a dashboard and shows the result as a table or a graph.
