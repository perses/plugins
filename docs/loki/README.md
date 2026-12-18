---
tags:
  - datasource
---

# Loki plugins

The Loki package includes several plugins that provide comprehensive support for Grafana Loki log aggregation in Perses dashboards.

## Datasource (`LokiDatasource`)

The Loki datasource enables connection between Perses and your Loki instance for log aggregation and querying. It works with log-related panels and queries.

It supports the [proxy](https://perses.dev/perses/docs/concepts/proxy/) feature of Perses that allows to restrict the access to your data source.

See also technical docs related to this plugin:

- [Data model](./model.md#lokidatasource)
- [Dashboard-as-Code Go lib](./go-sdk/datasource.md)

## Time Series Query (`LokiTimeSeriesQuery`)

The Loki time series query plugin enables querying metric data from your Loki instance using LogQL aggregation queries for time-based visualization.

The step between data points is calculated from the time range and the panel width, with a minimum of 15 seconds, and rounded up to whole seconds. The start and end of a range query are aligned to multiples of the step, on the same grid as the Prometheus plugin. The end is rounded up so that the newest logs are counted, which means the last point covers an interval that is still in progress.

### Built-in variables

The Loki package provides built-in variables that can be used within your LogQL queries:

- **`$__interval`**: The step between data points. Use it as the range of functions like `count_over_time()` or `sum_over_time()` to get one non-overlapping window per point, for example `sum(count_over_time({job="app"}[$__interval]))`. A fixed range larger than the step counts the same logs at several points.
- **`$__interval_ms`**: Same as `$__interval` but in milliseconds.

See also technical docs related to this plugin:

- [Data model](./model.md#lokitimeseriesquery)
- [Dashboard-as-Code Go lib](./go-sdk/timeseries-query.md)

## Log Query (`LokiLogQuery`)

The Loki log query plugin enables querying log data from your Loki instance using LogQL syntax. It supports log queries, filtering, and text search.

See also technical docs related to this plugin:

- [Data model](./model.md#lokilogquery)
- [Dashboard-as-Code Go lib](./go-sdk/log-query.md)
