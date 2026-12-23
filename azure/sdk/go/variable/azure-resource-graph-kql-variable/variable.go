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

package resourcegraphkqlvariable

import (
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/perses/perses/go-sdk/datasource"
	listvariable "github.com/perses/perses/go-sdk/variable/list-variable"
)

const PluginKind = "AzureResourceGraphKqlVariable"

type PluginSpec struct {
	Datasource       *datasource.Selector `json:"datasource,omitempty" yaml:"datasource,omitempty"`
	KQLQuery         string               `json:"kqlQuery" yaml:"kqlQuery"`
	Subscriptions    []string             `json:"subscriptions,omitempty" yaml:"subscriptions,omitempty"`
	ManagementGroups []string             `json:"managementGroups,omitempty" yaml:"managementGroups,omitempty"`
	LabelColumnName  string               `json:"labelColumnName,omitempty" yaml:"labelColumnName,omitempty"`
	ValueColumnName  string               `json:"valueColumnName" yaml:"valueColumnName"`
}

type Option func(plugin *Builder) error

func create(kqlQuery string, valueColumnName string, options ...Option) (Builder, error) {
	builder := &Builder{
		PluginSpec: PluginSpec{},
	}

	defaults := []Option{
		KQLQuery(kqlQuery),
		ValueColumnName(valueColumnName),
	}

	for _, opt := range append(defaults, options...) {
		if err := opt(builder); err != nil {
			return *builder, err
		}
	}

	return *builder, builder.validate()
}

type Builder struct {
	PluginSpec `json:",inline" yaml:",inline"`
}

var uuidRegexp = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

// validate mirrors the constraints of the CUE schema.
func (s *PluginSpec) validate() error {
	if len(s.KQLQuery) == 0 {
		return errors.New("kqlQuery cannot be empty")
	}
	if len(s.ValueColumnName) == 0 {
		return errors.New("valueColumnName cannot be empty")
	}
	if len(s.Subscriptions) > 0 && len(s.ManagementGroups) > 0 {
		return errors.New("subscriptions and management groups are mutually exclusive")
	}
	for _, sub := range s.Subscriptions {
		// A variable is defined as a string starting with "$" as a best effort estimation of the real variable syntax.
		if !uuidRegexp.MatchString(sub) && !strings.HasPrefix(sub, "$") {
			return fmt.Errorf("subscription %q must be a UUID or a variable", sub)
		}
	}
	for _, mg := range s.ManagementGroups {
		if len(mg) == 0 {
			return errors.New("management groups cannot contain an empty value")
		}
	}
	return nil
}

func AzureResourceGraphKQL(kqlQuery string, valueColumnName string, options ...Option) listvariable.Option {
	return func(builder *listvariable.Builder) error {
		plugin, err := create(kqlQuery, valueColumnName, options...)
		if err != nil {
			return err
		}
		builder.ListVariableSpec.Plugin.Kind = PluginKind
		builder.ListVariableSpec.Plugin.Spec = plugin
		return nil
	}
}
