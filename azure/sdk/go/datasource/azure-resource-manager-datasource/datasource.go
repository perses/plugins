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

package resourcemanagerdatasource

import (
	"encoding/json"
	"fmt"

	"github.com/perses/perses/go-sdk/datasource"
	httpSpec "github.com/perses/spec/go/datasource/proxy/http"
)

const PluginKind = "AzureResourceManagerDatasource"

type PluginSpec struct {
	DirectURL           string          `json:"directUrl,omitempty" yaml:"directUrl,omitempty"`
	Proxy               *httpSpec.Proxy `json:"proxy,omitempty" yaml:"proxy,omitempty"`
	MaxRequestsPerQuery *int            `json:"maxRequestsPerQuery,omitempty" yaml:"maxRequestsPerQuery,omitempty"`
}

// There is little reason for a user to change to a different URL since all the APIs
// require targeting this endpoint to work anyway.
const AzureManagementAPIURL = "https://management.azure.com"

func (s *PluginSpec) UnmarshalJSON(data []byte) error {
	type plain PluginSpec
	var tmp PluginSpec
	if err := json.Unmarshal(data, (*plain)(&tmp)); err != nil {
		return err
	}
	if err := (&tmp).validate(); err != nil {
		return err
	}
	*s = tmp
	return nil
}

func (s *PluginSpec) UnmarshalYAML(unmarshal func(interface{}) error) error {
	var tmp PluginSpec
	type plain PluginSpec
	if err := unmarshal((*plain)(&tmp)); err != nil {
		return err
	}
	if err := (&tmp).validate(); err != nil {
		return err
	}
	*s = tmp
	return nil
}

func (s *PluginSpec) validate() error {
	if len(s.DirectURL) == 0 && s.Proxy == nil {
		return fmt.Errorf("directUrl or proxy cannot be empty")
	}
	if len(s.DirectURL) > 0 && s.Proxy != nil {
		return fmt.Errorf("at most directUrl or proxy must be configured")
	}
	if s.MaxRequestsPerQuery != nil && *s.MaxRequestsPerQuery <= 0 {
		return fmt.Errorf("maxRequestsPerQuery must be greater than 0")
	}
	return nil
}

type Option func(plugin *Builder) error

func create(options ...Option) (Builder, error) {
	builder := &Builder{
		PluginSpec: PluginSpec{},
	}

	var defaults []Option

	for _, opt := range append(defaults, options...) {
		if err := opt(builder); err != nil {
			return *builder, err
		}
	}

	if err := builder.validate(); err != nil {
		return *builder, err
	}

	return *builder, nil
}

type Builder struct {
	PluginSpec `json:",inline" yaml:",inline"`
}

func AzureResourceManager(options ...Option) datasource.Option {
	return func(builder *datasource.Builder) error {
		plugin, err := create(options...)
		if err != nil {
			return err
		}

		builder.Spec.Plugin.Kind = PluginKind
		builder.Spec.Plugin.Spec = plugin.PluginSpec
		return nil
	}
}

func Selector(datasourceName string) (*datasource.Selector, error) {
	return datasource.NewSelector(PluginKind, datasourceName)
}
