// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// https://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

package resourcegraphkqlquery

import (
	"errors"

	"github.com/perses/perses/go-sdk/datasource"
	"github.com/perses/perses/go-sdk/query"
	pluginSpec "github.com/perses/spec/go/plugin"
)

const PluginKind = "AzureResourceGraphKqlQuery"

type PluginSpec struct {
	Datasource       *datasource.Selector `json:"datasource,omitempty" yaml:"datasource,omitempty"`
	KQLQuery         string               `json:"kqlQuery" yaml:"kqlQuery"`
	Subscriptions    []string             `json:"subscriptions,omitempty" yaml:"subscriptions,omitempty"`
	ManagementGroups []string             `json:"managementGroups,omitempty" yaml:"managementGroups,omitempty"`
}

type Option func(plugin *Builder) error

func create(kqlQuery string, options ...Option) (Builder, error) {
	builder := &Builder{
		PluginSpec: PluginSpec{},
	}

	defaults := []Option{
		KQLQuery(kqlQuery),
	}

	for _, opt := range append(defaults, options...) {
		if err := opt(builder); err != nil {
			return *builder, err
		}
	}

	if len(builder.Subscriptions) > 0 && len(builder.ManagementGroups) > 0 {
		return *builder, errors.New("subscriptions and management groups are mutually exclusive")
	}

	return *builder, nil
}

type Builder struct {
	PluginSpec `json:",inline" yaml:",inline"`
}

func AzureResourceGraphKQL(kqlQuery string, options ...Option) query.Option {
	plugin, err := create(kqlQuery, options...)
	return query.Option{
		Kind: pluginSpec.KindJsonQuery,
		Plugin: pluginSpec.Plugin{
			Kind: PluginKind,
			Spec: plugin,
		},
		Error: err,
	}
}
