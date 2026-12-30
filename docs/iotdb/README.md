---
tags:
    - datasource
---

# IoTDB plugins

The IoTDB package provides plugins that query Apache IoTDB 2.x through its REST API, so Perses dashboards can chart
the table model data.

## Datasource (`IoTDBDatasource`)

The IoTDB datasource connects Perses to the IoTDB REST service, which must be enabled (`enable_rest_service=true`) and
listens on port `18080` by default. It supports the
[proxy](https://perses.dev/perses/docs/concepts/proxy/) feature of Perses, which is the recommended setup: the
credentials stay in a Perses Secret and the proxy injects the Basic authentication. Use a read-only IoTDB user for
dashboards.

See also technical docs related to this plugin:

- [Data model](./model.md#iotdbdatasource)
- [Dashboard-as-Code Go lib](./go-sdk/datasource.md)

## Time Series Query (`IoTDBTimeSeriesQuery`)

The IoTDB time series query runs SQL against the IoTDB table model. The query must return a `time` column; number-typed
and boolean columns are values and every other column is a label that splits the rows into series. Use `{start}` and
`{end}` to filter on the dashboard time range.

See also technical docs related to this plugin:

- [Data model](./model.md#iotdbtimeseriesquery)
- [Dashboard-as-Code Go lib](./go-sdk/timeseries-query.md)
