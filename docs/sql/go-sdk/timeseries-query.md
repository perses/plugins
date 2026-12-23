# SQL Time Series Query Go SDK

## Constructor

```golang
import timeseries "github.com/perses/plugins/sql/sdk/go/query/time-series"

var options []timeseries.Option
timeseries.SQLTimeSeriesQuery("SELECT time, value FROM metrics WHERE $__timeFilter(time)", options...)
```

Need to provide the SQL query and a list of options.

## Default options

- [Query()](#query): with the query provided in the constructor.

## Available options

#### Query

```golang
timeseries.Query("SELECT time, value FROM metrics WHERE $__timeFilter(time)")
```

Define the SQL query.

#### Datasource

```golang
timeseries.Datasource("metrics")
```

Select the SQL datasource, by name or as a variable such as `$datasource`. Without it, the default one is used.

#### MinStep

```golang
timeseries.MinStep(60)
```

Set the lower bound of the query interval, in seconds.

#### TimeColumn

```golang
timeseries.TimeColumn("created_at")
```

Name the column holding the timestamps.

#### LabelColumns

```golang
timeseries.LabelColumns("host")
```

Choose the columns splitting the series.

#### ValueColumns

```golang
timeseries.ValueColumns("cpu_percent")
```

Choose the columns becoming series.

#### TimeFormat

```golang
timeseries.TimeFormat(timeseries.TimeFormatUnix)
```

Set how the time column stores its values: `TimeFormatISO8601`, `TimeFormatUnix` or `TimeFormatUnixMillis`.
