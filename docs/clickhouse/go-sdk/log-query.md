# ClickHouse Log Query Go SDK

## Constructor

```golang
import log "github.com/perses/plugins/clickhouse/sdk/go/query/log"

var options []log.Option
log.ClickHouseLogQuery("SELECT Timestamp, Body, SeverityText FROM otel_logs WHERE $__timeFilter(Timestamp) ORDER BY Timestamp DESC LIMIT 1000", options...)
```

Need to provide the SQL query expression and a list of options. See [Writing log queries](../queries.md#log-queries).

## Default options

- [Query()](#query): with the expression provided in the constructor.

## Available options

#### Query

```golang
import log "github.com/perses/plugins/clickhouse/sdk/go/query/log"

log.Query("SELECT Timestamp, Body, SeverityText, ServiceName FROM otel_logs WHERE $__timeFilter(Timestamp) AND SeverityText IN ('ERROR', 'WARN')")
```

Define the SQL query expression.

#### Datasource

```golang
import log "github.com/perses/plugins/clickhouse/sdk/go/query/log"

log.Datasource("MyClickHouseDatasource")
```

Define the datasource the query will use.

#### QueryBuilder

```golang
import querybuilder "github.com/perses/plugins/clickhouse/sdk/go/query/builder"
import log "github.com/perses/plugins/clickhouse/sdk/go/query/log"

log.QueryBuilder(querybuilder.Spec{
	Table:      "otel_logs",
	TimeColumn: "Timestamp",
	Filters: []querybuilder.Filter{
		{Column: "ServiceName", Operator: querybuilder.OperatorEqual, Value: "checkout"},
	},
})
```

Define the state of the [query builder](../queries.md#query-builder) that wrote the query, so that the builder of the query editor can edit the query again. It does not change what runs: the query is the statement that runs. See [Query builder](../model.md#query-builder).

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"
	"github.com/perses/perses/go-sdk/panel"
	panelgroup "github.com/perses/perses/go-sdk/panel-group"
	log "github.com/perses/plugins/clickhouse/sdk/go/query/log"
	logstable "github.com/perses/plugins/logstable/sdk/go"
)

func main() {
	dashboard.New("ClickHouse Logs Dashboard",
		dashboard.AddPanelGroup("Application Logs",
			panelgroup.AddPanel("Error Logs",
				logstable.LogsTable(),
				panel.AddQuery(
					log.ClickHouseLogQuery(`
						SELECT Timestamp, Body, SeverityText, ServiceName
						FROM otel_logs
						WHERE $__timeFilter(Timestamp) AND SeverityText = 'ERROR'
						ORDER BY Timestamp DESC
						LIMIT 1000
					`),
				),
			),
		),
	)
}
```
