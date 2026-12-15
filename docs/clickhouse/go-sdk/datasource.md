# ClickHouse Datasource Go SDK

## Constructor

```golang
import "github.com/perses/plugins/clickhouse/sdk/go/datasource"

var options []datasource.Option
datasource.ClickHouse(options...)
```

Need a list of options. At least direct URL or proxy URL, in order to work.

## Default options

- None

## Available options

#### Direct URL

```golang
import "github.com/perses/plugins/clickhouse/sdk/go/datasource"

datasource.DirectURL("http://clickhouse.example.com:8123")
```

Configure the access to the ClickHouse datasource with a direct URL.

#### Proxy

```golang
import "github.com/perses/plugins/clickhouse/sdk/go/datasource"

datasource.HTTPProxy("https://current-domain-name.io", httpProxyOptions...)
```

Configure the access to the ClickHouse datasource with a proxy URL. More info at [HTTP Proxy](https://perses.dev/perses/docs/dac/go/helper/http-proxy).

#### Database

```golang
import "github.com/perses/plugins/clickhouse/sdk/go/datasource"

datasource.Database("otel")
```

Define the database the table names without a database are read from. By default, it is the database named `default`.

#### Setting

```golang
import "github.com/perses/plugins/clickhouse/sdk/go/datasource"

datasource.Setting("max_execution_time", 30)
```

Add a ClickHouse setting sent with every query. The value is a string, a number or a boolean. Settings can not replace the ones the plugin relies on, such as `readonly`.

#### Logs table

```golang
import "github.com/perses/plugins/clickhouse/sdk/go/datasource"

datasource.LogsTable(datasource.Logs{Table: "app.logs", BodyColumn: "message"})
```

Tell where the logs are, and the role of their columns: `Table`, `TimeColumn`, `BodyColumn`, `ServiceColumn` and `TraceIDColumn`. An empty setting is the one of the logs table of the ClickHouse exporter of the OpenTelemetry Collector.

#### Traces table

```golang
import "github.com/perses/plugins/clickhouse/sdk/go/datasource"

datasource.TracesTable("app.spans")
```

Set the table of the spans, in the schema of the ClickHouse exporter of the OpenTelemetry Collector. It defaults to `otel_traces`.

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"
	"github.com/perses/perses/go-sdk/http"

	chDs "github.com/perses/plugins/clickhouse/sdk/go/datasource"
)

func main() {
	dashboard.New("ClickHouse Dashboard",
		dashboard.AddDatasource("clickhouseMain", chDs.ClickHouse(
			chDs.Database("otel"),
			chDs.HTTPProxy("http://clickhouse.example.com:8123",
				http.AddAllowedEndpoint("POST", "^/$"),
				http.AddAllowedEndpoint("GET", "^/ping$"),
				http.Secret("clickhouse_secret_config"),
			),
		)),
	)
}
```
