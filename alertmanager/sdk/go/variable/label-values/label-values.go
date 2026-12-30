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

package labelvalues

import (
	"errors"
	"strings"

	"github.com/perses/perses/go-sdk/datasource"
	list_variable "github.com/perses/perses/go-sdk/variable/list-variable"
)

const PluginKind = "AlertManagerLabelValuesVariable"

type PluginSpec struct {
	Datasource  *datasource.Selector `json:"datasource,omitempty" yaml:"datasource,omitempty"`
	LabelName   string               `json:"labelName" yaml:"labelName"`
	Filters     []string             `json:"filters,omitempty" yaml:"filters,omitempty"`
	Active      *bool                `json:"active,omitempty" yaml:"active,omitempty"`
	Silenced    *bool                `json:"silenced,omitempty" yaml:"silenced,omitempty"`
	Inhibited   *bool                `json:"inhibited,omitempty" yaml:"inhibited,omitempty"`
	Unprocessed *bool                `json:"unprocessed,omitempty" yaml:"unprocessed,omitempty"`
}

type Option func(plugin *Builder) error

func create(labelName string, options ...Option) (Builder, error) {
	builder := &Builder{
		PluginSpec: PluginSpec{},
	}

	defaults := []Option{
		LabelName(labelName),
	}

	for _, opt := range append(defaults, options...) {
		if err := opt(builder); err != nil {
			return *builder, err
		}
	}

	if strings.TrimSpace(builder.LabelName) == "" {
		return *builder, errors.New("labelName cannot be empty")
	}

	return *builder, nil
}

type Builder struct {
	PluginSpec `json:",inline" yaml:",inline"`
}

func AlertManagerLabelValues(labelName string, options ...Option) list_variable.Option {
	return func(builder *list_variable.Builder) error {
		t, err := create(labelName, options...)
		if err != nil {
			return err
		}
		builder.ListVariableSpec.Plugin.Kind = PluginKind
		builder.ListVariableSpec.Plugin.Spec = t
		return nil
	}
}
