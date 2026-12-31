# InfluxDB Time Series Query Go SDK

## Constructor

```golang
import timeseries "github.com/perses/plugins/influxdb/sdk/go/query/time-series"

var options []timeseries.Option
timeseries.InfluxDBTimeSeriesQuery("SELECT time, value FROM cpu WHERE $__timeFilter(time)", options...)
```

Need to provide the query and a list of options.

## Default options

- [Query()](#query): with the query provided in the constructor.

## Available options

#### Query

```golang
timeseries.Query("SELECT time, value FROM cpu WHERE $__timeFilter(time)")
```

Define the query.

#### Datasource

```golang
timeseries.Datasource("metrics")
```

Select the datasource, by name or as a variable such as `$datasource`. Without it, the default one is used.

#### QueryLanguage

```golang
timeseries.QueryLanguage(timeseries.Flux)
```

`InfluxQL`, `SQL` or `Flux`. Without it, InfluxQL is used with version v1 and SQL with version v3.

#### SeriesNameFormat

```golang
timeseries.SeriesNameFormat("{{host}}")
```

Set the legend.

#### TimeColumn

```golang
timeseries.TimeColumn("created_at")
```

Name the column holding the timestamps (SQL only).

#### LabelColumns

```golang
timeseries.LabelColumns("host")
```

Choose the columns splitting the series (InfluxQL and SQL).

#### ValueColumns

```golang
timeseries.ValueColumns("usage")
```

Choose the columns becoming series (InfluxQL and SQL).

#### MinStep

```golang
timeseries.MinStep(60)
```

Set the lower bound of the query interval, in seconds.
