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

package trace

import (
	"github.com/perses/perses/go-sdk/datasource"
	"github.com/perses/perses/go-sdk/query"
	querybuilder "github.com/perses/plugins/clickhouse/sdk/go/query/builder"
	"github.com/perses/spec/go/plugin"
)

const PluginKind = "ClickHouseTraceQuery"

type PluginSpec struct {
	Datasource   *datasource.Selector `json:"datasource,omitempty" yaml:"datasource,omitempty"`
	Query        string               `json:"query" yaml:"query"`
	Table        string               `json:"table,omitempty" yaml:"table,omitempty"`
	Limit        *int                 `json:"limit,omitempty" yaml:"limit,omitempty"`
	QueryBuilder *querybuilder.Spec   `json:"builder,omitempty" yaml:"builder,omitempty"`
}

type Option func(plugin *Builder) error

func create(query string, options ...Option) (Builder, error) {
	builder := &Builder{
		PluginSpec: PluginSpec{},
	}

	defaults := []Option{
		Query(query),
	}

	for _, opt := range append(defaults, options...) {
		if err := opt(builder); err != nil {
			return *builder, err
		}
	}

	return *builder, nil
}

type Builder struct {
	PluginSpec `json:",inline" yaml:",inline"`
}

// ClickHouseTraceQuery reads a trace, when expr is a trace ID or a variable holding one, or searches the traces of
// the spans returned by expr, a query returning their "TraceId" and "Timestamp" columns.
func ClickHouseTraceQuery(expr string, options ...Option) query.Option {
	plg, err := create(expr, options...)
	return query.Option{
		Kind: plugin.KindTraceQuery,
		Plugin: plugin.Plugin{
			Kind: PluginKind,
			Spec: plg,
		},
		Error: err,
	}
}
