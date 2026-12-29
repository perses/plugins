# InfluxDB Datasource Go SDK

## Constructor

```golang
import "github.com/perses/plugins/influxdb/sdk/go/datasource"

var options []datasource.Option
datasource.InfluxDB(options...)
```

`Version`, one of `DirectURL` and `HTTPProxy`, and `Database` (v1) or `Bucket` (v3) are required. `Bucket` and
`Organization` are only accepted with `VersionV3`, `Database` only with `VersionV1`.

## Default options

- None

## Available options

#### Version

```golang
datasource.Version(datasource.VersionV3)
```

`VersionV1` for InfluxDB 1.x, `VersionV3` for InfluxDB 2.x and 3.

#### HTTPProxy

```golang
import "github.com/perses/perses/go-sdk/http"

datasource.HTTPProxy("http://influxdb.example.com:8181",
	http.AddAllowedEndpoint("POST", "/api/v3/query_sql"),
	http.WithSecret("influxdb-reader"),
)
```

Reach InfluxDB through the Perses server.

#### DirectURL

```golang
datasource.DirectURL("https://influxdb.example.com")
```

Reach InfluxDB directly from the browser.

#### Database

```golang
datasource.Database("metrics")
```

Database to query with version v1.

#### Bucket

```golang
datasource.Bucket("metrics")
```

Database (bucket) to query with version v3.

#### Organization

```golang
datasource.Organization("my-org")
```

Organization of InfluxDB 2.x, needed by Flux queries.

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"
	"github.com/perses/perses/go-sdk/http"

	influxDs "github.com/perses/plugins/influxdb/sdk/go/datasource"
)

func main() {
	dashboard.New("InfluxDB Dashboard",
		dashboard.AddDatasource("metrics", influxDs.InfluxDB(
			influxDs.Version(influxDs.VersionV3),
			influxDs.Bucket("metrics"),
			influxDs.HTTPProxy("http://influxdb.example.com:8181",
				http.AddAllowedEndpoint("POST", "/api/v3/query_sql"),
				http.WithSecret("influxdb-reader"),
			),
		)),
	)
}
```
