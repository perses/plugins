---
tags:
    - datasource
---

# InfluxDB plugins

The InfluxDB package includes plugins that query InfluxDB 1.x, 2.x and 3, so Perses dashboards can chart and list time
series data with InfluxQL, SQL or Flux.

| Server       | Datasource `version` | Query languages         |
|--------------|----------------------|-------------------------|
| InfluxDB 1.x | `v1`                 | InfluxQL                |
| InfluxDB 2.x | `v3`                 | Flux, InfluxQL          |
| InfluxDB 3   | `v3`                 | SQL (default), InfluxQL |

## Datasource (`InfluxDBDatasource`)

The datasource reaches InfluxDB through the HTTP [proxy](https://perses.dev/perses/docs/concepts/proxy/) of Perses, so
the token or password stays in a Perses Secret, or directly from the browser. Use a token or user that may only read.

See also technical docs related to this plugin:

- [Data model](./model.md#influxdbdatasource)
- [Go SDK](./go-sdk/datasource.md)

## Time Series Query (`InfluxDBTimeSeriesQuery`)

Numeric and boolean columns of the result become series, and text columns (the tags) become labels that split them. Use
the `$__timeFilter(column)` macro to filter on the dashboard time range.

See also technical docs related to this plugin:

- [Data model](./model.md#influxdbtimeseriesquery)
- [Go SDK](./go-sdk/timeseries-query.md)

## Explorer (`InfluxDBExplorer`)

The InfluxDB explorer runs InfluxDB queries outside of a dashboard and shows the result as a table, with the columns as
the database returns them, or as a graph.
