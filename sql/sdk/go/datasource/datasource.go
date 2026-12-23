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

// Package datasource builds SQL datasources for Dashboard-as-Code.
package datasource

import (
	"encoding/json"

	"github.com/perses/perses/go-sdk/datasource"
	datasourceSQL "github.com/perses/spec/go/datasource/proxy/sql"
)

const (
	PluginKind = "SQLDatasource"
)

type Option func(plugin *Builder) error

func create(options ...Option) (Builder, error) {
	builder := &Builder{
		Proxy: datasourceSQL.Proxy{Kind: datasourceSQL.ProxyKindName},
	}

	for _, opt := range options {
		if err := opt(builder); err != nil {
			return *builder, err
		}
	}

	return *builder, validate(builder.Proxy.Spec)
}

// validate applies the checks of the spec, which run when a config is read.
func validate(config datasourceSQL.Config) error {
	data, err := json.Marshal(config)
	if err != nil {
		return err
	}
	return json.Unmarshal(data, &datasourceSQL.Config{})
}

type Builder struct {
	Proxy datasourceSQL.Proxy `json:"proxy" yaml:"proxy"`
}

// SQL adds a SQL datasource. One of Postgres, MySQL or MariaDB is required.
func SQL(options ...Option) datasource.Option {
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
