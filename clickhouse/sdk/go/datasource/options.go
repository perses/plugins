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

package datasource

import (
	"github.com/perses/perses/go-sdk/http"
)

func DirectURL(url string) Option {
	return func(builder *Builder) error {
		builder.DirectURL = url
		return nil
	}
}

func HTTPProxy(url string, options ...http.Option) Option {
	return func(builder *Builder) error {
		p, err := http.New(url, options...)
		if err != nil {
			return err
		}
		builder.Proxy = &p.Proxy
		return nil
	}
}

// Database sets the database the unqualified table names of the queries are read from, e.g. the one holding the
// OpenTelemetry tables. It defaults to the database named "default".
func Database(database string) Option {
	return func(builder *Builder) error {
		builder.Database = database
		return nil
	}
}

// Setting adds a ClickHouse setting sent with every query, e.g. Setting("max_execution_time", 30). The value is a
// string, a number or a boolean. Settings can not replace the ones the plugin relies on, such as readonly.
func Setting(name string, value any) Option {
	return func(builder *Builder) error {
		if builder.Settings == nil {
			builder.Settings = map[string]any{}
		}
		builder.Settings[name] = value
		return nil
	}
}

// LogsTable tells where the logs are, and the role of their columns. Empty settings are the OpenTelemetry ones.
func LogsTable(logs Logs) Option {
	return func(builder *Builder) error {
		builder.Logs = &logs
		return nil
	}
}

// TracesTable sets the table of the spans, in the schema of the ClickHouse exporter of the OpenTelemetry Collector.
// It defaults to "otel_traces".
func TracesTable(table string) Option {
	return func(builder *Builder) error {
		builder.Traces = &Traces{Table: table}
		return nil
	}
}
