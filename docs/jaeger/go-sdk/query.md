# Jaeger Query Builder

## Constructor

```golang
import query "github.com/perses/plugins/jaeger/sdk/go/query"

var options []query.Option
query.Trace(options...)
```

Need a list of options. At least a trace ID or a service, in order to work.

## Default options

- None

## Available options

#### Datasource

```golang
import query "github.com/perses/plugins/jaeger/sdk/go/query"

query.Datasource("MySuperJaegerDatasource")
```

Define the datasource the query will use.

#### TraceID

```golang
import query "github.com/perses/plugins/jaeger/sdk/go/query"

query.TraceID("4bf92f3577b34da6a3ce929d0e0e4736")
```

Define the ID of the trace to get, 16 or 32 hexadecimal characters. When it is set, the search options below are ignored.

#### Service

```golang
import query "github.com/perses/plugins/jaeger/sdk/go/query"

query.Service("frontend")
```

Define the service of the traces to search. Required when no trace ID is set.

#### Operation

```golang
import query "github.com/perses/plugins/jaeger/sdk/go/query"

query.Operation("GET /api/cart")
```

Only search the traces with a span of this operation.

#### SpanKind

```golang
import query "github.com/perses/plugins/jaeger/sdk/go/query"

query.SpanKind("server")
```

Only search the traces with a span of this kind: `internal`, `server`, `client`, `producer` or `consumer`. Needs Jaeger 2.19 or later, older releases ignore this filter.

#### Tags

```golang
import query "github.com/perses/plugins/jaeger/sdk/go/query"

query.Tags(`{"http.status_code": 500}`)
```

Only search the traces with a span that has these tags (span attributes). The tags are a JSON object with string, number or boolean values. Needs Jaeger 2.19 or later, older releases ignore this filter.

#### MinDuration

```golang
import query "github.com/perses/plugins/jaeger/sdk/go/query"

query.MinDuration("100ms")
```

Only search the traces with a span that lasts at least this duration.

#### MaxDuration

```golang
import query "github.com/perses/plugins/jaeger/sdk/go/query"

query.MaxDuration("5s")
```

Only search the traces with a span that lasts at most this duration.

#### Limit

```golang
import query "github.com/perses/plugins/jaeger/sdk/go/query"

query.Limit(50)
```

Limit the number of traces returned by the search. Default: 20.

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"
	"github.com/perses/perses/go-sdk/panel"
	panelgroup "github.com/perses/perses/go-sdk/panel-group"
	query "github.com/perses/plugins/jaeger/sdk/go/query"
	tracetable "github.com/perses/plugins/tracetable/sdk/go"
)

func main() {
	dashboard.New("Jaeger Dashboard",
		dashboard.AddPanelGroup("Trace Analysis",
			panelgroup.AddPanel("Slow Requests",
				tracetable.Chart(),
				panel.AddQuery(
					query.Trace(
						query.Service("frontend"),
						query.MinDuration("100ms"),
						query.Limit(50),
					),
				),
			),
		),
	)
}
```
