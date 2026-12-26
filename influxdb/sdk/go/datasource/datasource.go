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

// Package datasource builds InfluxDB datasources.
package datasource

import (
	"encoding/json"
	"errors"

	"github.com/perses/perses/go-sdk/datasource"
	"github.com/perses/spec/go/datasource/proxy/http"
)

const PluginKind = "InfluxDBDatasource"

// InfluxDBVersion is the major version of the InfluxDB server.
type InfluxDBVersion string

const (
	VersionV1 InfluxDBVersion = "v1"
	VersionV3 InfluxDBVersion = "v3"
)

type PluginSpec struct {
	DirectURL string          `json:"directUrl,omitempty" yaml:"directUrl,omitempty"`
	Proxy     *http.Proxy     `json:"proxy,omitempty" yaml:"proxy,omitempty"`
	Version   InfluxDBVersion `json:"version" yaml:"version"`
	// Database is the database to query (v1).
	Database string `json:"database,omitempty" yaml:"database,omitempty"`
	// Bucket is the database to query (v3).
	Bucket string `json:"bucket,omitempty" yaml:"bucket,omitempty"`
	// Organization is only needed by Flux queries (v3).
	Organization string `json:"organization,omitempty" yaml:"organization,omitempty"`
}

func (s *PluginSpec) UnmarshalJSON(data []byte) error {
	type plain PluginSpec
	var tmp PluginSpec
	if err := json.Unmarshal(data, (*plain)(&tmp)); err != nil {
		return err
	}
	if err := tmp.validate(); err != nil {
		return err
	}
	*s = tmp
	return nil
}

func (s *PluginSpec) UnmarshalYAML(unmarshal func(interface{}) error) error {
	type plain PluginSpec
	var tmp PluginSpec
	if err := unmarshal((*plain)(&tmp)); err != nil {
		return err
	}
	if err := tmp.validate(); err != nil {
		return err
	}
	*s = tmp
	return nil
}

func (s *PluginSpec) validate() error {
	if len(s.DirectURL) == 0 && s.Proxy == nil {
		return errors.New("directUrl or proxy cannot be empty")
	}
	if len(s.DirectURL) > 0 && s.Proxy != nil {
		return errors.New("at most directUrl or proxy must be configured")
	}
	switch s.Version {
	case VersionV1:
		if len(s.Database) == 0 {
			return errors.New("database is required for InfluxDB v1")
		}
		if len(s.Bucket) > 0 || len(s.Organization) > 0 {
			return errors.New("bucket and organization are only for InfluxDB v3")
		}
	case VersionV3:
		if len(s.Bucket) == 0 {
			return errors.New("bucket is required for InfluxDB v3")
		}
		if len(s.Database) > 0 {
			return errors.New("database is only for InfluxDB v1")
		}
	default:
		return errors.New("version must be either 'v1' or 'v3'")
	}
	return nil
}

type Option func(plugin *Builder) error

func create(options ...Option) (Builder, error) {
	builder := &Builder{PluginSpec: PluginSpec{}}
	for _, opt := range options {
		if err := opt(builder); err != nil {
			return *builder, err
		}
	}
	return *builder, builder.validate()
}

type Builder struct {
	PluginSpec `json:",inline" yaml:",inline"`
}

func InfluxDB(options ...Option) datasource.Option {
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

func Selector(name string) (*datasource.Selector, error) {
	return datasource.NewSelector(PluginKind, name)
}
