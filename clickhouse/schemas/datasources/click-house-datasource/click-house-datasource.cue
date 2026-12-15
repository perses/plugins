// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

package model

import (
	"github.com/perses/shared/cue/common"
	"github.com/perses/spec/cue/datasource"
)

#kind: "ClickHouseDatasource"

kind: #kind
spec: {
	datasource.#HTTPDatasourceSpec

	// Database the unqualified table names of the queries are read from.
	// Defaults to "default".
	database?: string

	// ClickHouse settings sent with every query, e.g. max_execution_time to bound how long a query runs.
	// They can not replace the settings the plugin relies on, such as readonly.
	settings?: [=~"^[A-Za-z_][A-Za-z0-9_]*$"]: string | number | bool

	// Where the logs are, and the role of their columns. Each setting defaults to the logs table of the ClickHouse
	// exporter of the OpenTelemetry Collector.
	logs?: close({
		// Table of the logs: "table" or "database.table". Defaults to "otel_logs".
		table?: string
		// Column holding the time of a log. Defaults to "Timestamp".
		timeColumn?: string
		// Column holding the line of a log. Defaults to "Body".
		bodyColumn?: string
		// Column holding the service that wrote a log. Defaults to "ServiceName".
		serviceColumn?: string
		// Column holding the ID of the trace a log was written in. Defaults to "TraceId".
		traceIdColumn?: string
	})

	// Where the traces are: a table in the schema of the ClickHouse exporter of the OpenTelemetry Collector.
	traces?: close({
		// Table of the spans: "table" or "database.table". Defaults to "otel_traces".
		table?: string
	})
}

#selector: common.#datasourceSelector & {_kind: #kind}
