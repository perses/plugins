# IoTDB Time Series Query Go SDK

## Constructor

```golang
import timeseries "github.com/perses/plugins/iotdb/sdk/go/query/time-series"

var options []timeseries.Option
timeseries.IoTDBTimeSeriesQuery("SELECT time, device, temperature FROM sensor", options...)
```

Need to provide the SQL query expression and a list of options.

## Default options

- [Query()](#query): with the expression provided in the constructor.

## Available options

#### Query

```golang
import timeseries "github.com/perses/plugins/iotdb/sdk/go/query/time-series"

timeseries.Query("SELECT time, device, temperature FROM sensor")
```

Define the SQL query expression. `{start}` and `{end}` are replaced with the dashboard time range when the query runs.

#### Datasource

```golang
import timeseries "github.com/perses/plugins/iotdb/sdk/go/query/time-series"

timeseries.Datasource("MyIoTDBDatasource")
```

Define the datasource the query will use.

#### Database

```golang
import timeseries "github.com/perses/plugins/iotdb/sdk/go/query/time-series"

timeseries.Database("factory")
```

Define the IoTDB database sent with the REST request.

#### Label Columns

```golang
import timeseries "github.com/perses/plugins/iotdb/sdk/go/query/time-series"

timeseries.LabelColumns("device", "line")
```

Define the columns to use as labels instead of values, for example numeric tags.

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"
	"github.com/perses/perses/go-sdk/panel"
	panelgroup "github.com/perses/perses/go-sdk/panel-group"
	iotdbquery "github.com/perses/plugins/iotdb/sdk/go/query/time-series"
	timeseries "github.com/perses/plugins/timeserieschart/sdk/go"
)

func main() {
	dashboard.New("IoTDB Dashboard",
		dashboard.AddPanelGroup("Metrics",
			panelgroup.AddPanel("Temperature",
				timeseries.Chart(),
				panel.AddQuery(
					iotdbquery.IoTDBTimeSeriesQuery(`
						SELECT time, device, temperature
						FROM sensor
						WHERE time >= {start} AND time <= {end}
						ORDER BY time ASC
					`, iotdbquery.Database("factory"), iotdbquery.LabelColumns("device")),
				),
			),
		),
	)
}
```
