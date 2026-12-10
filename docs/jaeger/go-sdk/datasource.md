# Jaeger Datasource Go SDK

## Constructor

```golang
import "github.com/perses/plugins/jaeger/sdk/go/datasource"

var options []datasource.Option
datasource.Jaeger(options...)
```

Need a list of options. At least direct URL or proxy URL, in order to work.

## Default options

- None

## Available options

#### Direct URL

```golang
import "github.com/perses/plugins/jaeger/sdk/go/datasource"

datasource.DirectURL("http://jaeger.example.com:16686")
```

Set Jaeger plugin for the datasource with a direct URL.

#### Proxy

```golang
import "github.com/perses/plugins/jaeger/sdk/go/datasource"

datasource.HTTPProxy("http://jaeger.example.com:16686", httpProxyOptions...)
```

Set Jaeger plugin for the datasource with a proxy URL. More info at [HTTP Proxy](https://perses.dev/perses/docs/dac/go/helper/http-proxy).

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"

	jaegerDs "github.com/perses/plugins/jaeger/sdk/go/datasource"
)

func main() {
	dashboard.New("Jaeger Dashboard",
		dashboard.AddDatasource("jaegerMain", jaegerDs.Jaeger(jaegerDs.DirectURL("http://jaeger.example.com:16686"))),
	)
}
```
