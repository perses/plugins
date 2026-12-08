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
	"github.com/perses/perses/go-sdk/datasource"
	datasourceSpec "github.com/perses/spec/go/datasource"
)

const (
	PluginKind = "ClickHouseDatasource"
)

type Option func(plugin *Builder) error

func create(options ...Option) (Builder, error) {
	builder := &Builder{
		HTTPDatasourceSpec: datasourceSpec.HTTPDatasourceSpec{},
	}

	var defaults []Option

	for _, opt := range append(defaults, options...) {
		if err := opt(builder); err != nil {
			return *builder, err
		}
	}

	return *builder, nil
}

// Logs tells where the logs are, and the role of their columns. An empty setting is the one of the logs table of the
// ClickHouse exporter of the OpenTelemetry Collector.
type Logs struct {
	// Table of the logs: "table" or "database.table". Defaults to "otel_logs".
	Table string `json:"table,omitempty" yaml:"table,omitempty"`
	// Column holding the time of a log. Defaults to "Timestamp".
	TimeColumn string `json:"timeColumn,omitempty" yaml:"timeColumn,omitempty"`
	// Column holding the line of a log. Defaults to "Body".
	BodyColumn string `json:"bodyColumn,omitempty" yaml:"bodyColumn,omitempty"`
	// Column holding the service that wrote a log. Defaults to "ServiceName".
	ServiceColumn string `json:"serviceColumn,omitempty" yaml:"serviceColumn,omitempty"`
	// Column holding the ID of the trace a log was written in. Defaults to "TraceId".
	TraceIDColumn string `json:"traceIdColumn,omitempty" yaml:"traceIdColumn,omitempty"`
}

// Traces tells where the traces are: a table in the schema of the ClickHouse exporter of the OpenTelemetry Collector.
type Traces struct {
	// Table of the spans: "table" or "database.table". Defaults to "otel_traces".
	Table string `json:"table,omitempty" yaml:"table,omitempty"`
}

type Builder struct {
	datasourceSpec.HTTPDatasourceSpec `json:",inline" yaml:",inline"`
	// Database the unqualified table names of the queries are read from.
	Database string `json:"database,omitempty" yaml:"database,omitempty"`
	// ClickHouse settings sent with every query, e.g. max_execution_time.
	Settings map[string]any `json:"settings,omitempty" yaml:"settings,omitempty"`
	// Where the logs are, and the role of their columns.
	Logs *Logs `json:"logs,omitempty" yaml:"logs,omitempty"`
	// Where the traces are.
	Traces *Traces `json:"traces,omitempty" yaml:"traces,omitempty"`
}

func ClickHouse(options ...Option) datasource.Option {
	return func(builder *datasource.Builder) error {
		plugin, err := create(options...)
		if err != nil {
			return err
		}

		builder.Spec.Plugin.Kind = PluginKind
		builder.Spec.Plugin.Spec = plugin
		return nil
	}
}

func Selector(name string) (*datasource.Selector, error) {
	return datasource.NewSelector(PluginKind, name)
}
