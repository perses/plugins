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

// Package timeseries builds InfluxDB time series queries.
package timeseries

import (
	"errors"

	"github.com/perses/perses/go-sdk/datasource"
	"github.com/perses/perses/go-sdk/query"
	"github.com/perses/spec/go/plugin"
)

const PluginKind = "InfluxDBTimeSeriesQuery"

// Language is the query language. When unset, InfluxQL is used for v1 and SQL for v3 datasources.
type Language string

const (
	InfluxQL Language = "influxql"
	SQL      Language = "sql"
	Flux     Language = "flux"
)

type PluginSpec struct {
	Datasource       *datasource.Selector `json:"datasource,omitempty" yaml:"datasource,omitempty"`
	Query            string               `json:"query" yaml:"query"`
	QueryLanguage    Language             `json:"queryLanguage,omitempty" yaml:"queryLanguage,omitempty"`
	SeriesNameFormat string               `json:"seriesNameFormat,omitempty" yaml:"seriesNameFormat,omitempty"`
	TimeColumn       string               `json:"timeColumn,omitempty" yaml:"timeColumn,omitempty"`
	ValueColumns     []string             `json:"valueColumns,omitempty" yaml:"valueColumns,omitempty"`
	LabelColumns     []string             `json:"labelColumns,omitempty" yaml:"labelColumns,omitempty"`
	MinStep          int                  `json:"minStep,omitempty" yaml:"minStep,omitempty"`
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

	if len(builder.Query) == 0 {
		return *builder, errors.New("query cannot be empty")
	}

	return *builder, nil
}

type Builder struct {
	PluginSpec `json:",inline" yaml:",inline"`
}

func InfluxDBTimeSeriesQuery(expr string, options ...Option) query.Option {
	plg, err := create(expr, options...)
	return query.Option{
		Kind: plugin.KindTimeSeriesQuery,
		Plugin: plugin.Plugin{
			Kind: PluginKind,
			Spec: plg,
		},
		Error: err,
	}
}
