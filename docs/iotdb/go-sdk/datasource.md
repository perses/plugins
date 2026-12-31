# IoTDB Datasource Go SDK

## Constructor

```golang
import "github.com/perses/plugins/iotdb/sdk/go/datasource"

var options []datasource.Option
datasource.IoTDB(options...)
```

Need a list of options. At least direct URL or proxy URL, in order to work.

## Default options

- None

## Available options

#### Direct URL

```golang
import "github.com/perses/plugins/iotdb/sdk/go/datasource"

datasource.DirectURL("http://iotdb.example.com:18080")
```

Configure the access to the IoTDB datasource with a direct URL.

#### Proxy

```golang
import "github.com/perses/plugins/iotdb/sdk/go/datasource"

datasource.HTTPProxy("https://iotdb.example.com:18080", httpProxyOptions...)
```

Configure the access to the IoTDB datasource with a proxy URL. More info at
[HTTP Proxy](https://perses.dev/perses/docs/dac/go/helper/http-proxy). See the [data model](../model.md#iotdbdatasource)
for the endpoints the proxy must allow.

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"
	"github.com/perses/perses/go-sdk/http"

	iotdbDs "github.com/perses/plugins/iotdb/sdk/go/datasource"
)

func main() {
	dashboard.New("IoTDB Dashboard",
		dashboard.AddDatasource("iotdbMain", iotdbDs.IoTDB(
			iotdbDs.HTTPProxy("https://iotdb.example.com:18080",
				http.AddAllowedEndpoint("POST", "/rest/table/v1/query"),
				http.AddAllowedEndpoint("GET", "/ping"),
				http.Secret("iotdb_secret_config"),
			),
		)),
	)
}
```
