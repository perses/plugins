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

package metricsbatchquery

import (
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/perses/perses/go-sdk/datasource"
	"github.com/perses/perses/go-sdk/query"
	pluginSpec "github.com/perses/spec/go/plugin"
)

const PluginKind = "AzureMetricsBatchQuery"

// AggregationType is one of the aggregations supported by the Azure Metrics Batch API.
type AggregationType string

const (
	AggregationAverage AggregationType = "average"
	AggregationCount   AggregationType = "count"
	AggregationMaximum AggregationType = "maximum"
	AggregationMinimum AggregationType = "minimum"
	AggregationTotal   AggregationType = "total"
)

type PluginSpec struct {
	Datasource      *datasource.Selector `json:"datasource,omitempty" yaml:"datasource,omitempty"`
	SubscriptionID  string               `json:"subscriptionId" yaml:"subscriptionId"`
	ResourceIDs     []string             `json:"resourceIds" yaml:"resourceIds"`
	MetricNamespace string               `json:"metricNamespace" yaml:"metricNamespace"`
	MetricNames     []string             `json:"metricNames" yaml:"metricNames"`
	Aggregations    []AggregationType    `json:"aggregations,omitempty" yaml:"aggregations,omitempty"`
	Filter          string               `json:"filter,omitempty" yaml:"filter,omitempty"`
	Interval        string               `json:"interval,omitempty" yaml:"interval,omitempty"`
	SinglePoint     *bool                `json:"singlePoint,omitempty" yaml:"singlePoint,omitempty"`
	FlattenMetrics  *bool                `json:"flattenMetrics,omitempty" yaml:"flattenMetrics,omitempty"`
	Top             *int                 `json:"top,omitempty" yaml:"top,omitempty"`
	OrderBy         string               `json:"orderBy,omitempty" yaml:"orderBy,omitempty"`
	RollupBy        string               `json:"rollupBy,omitempty" yaml:"rollupBy,omitempty"`
}

type Option func(plugin *Builder) error

func create(subscriptionID string, resourceIDs []string, metricNamespace string, metricNames []string, options ...Option) (Builder, error) {
	builder := &Builder{
		PluginSpec: PluginSpec{},
	}

	defaults := []Option{
		SubscriptionID(subscriptionID),
		ResourceIDs(resourceIDs...),
		MetricNamespace(metricNamespace),
		MetricNames(metricNames...),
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

var (
	uuidRegexp       = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
	resourceIDRegexp = regexp.MustCompile(`^/.+$`)
	intervalRegexp   = regexp.MustCompile(`^P(\d+Y)?(\d+M)?(\d+D)?(T(\d+H)?(\d+M)?(\d+S)?)?$`)
)

// validate mirrors the constraints of the CUE schema.
func (s *PluginSpec) validate() error {
	// A variable is defined as a string starting with "$" as a best effort estimation of the real variable syntax.
	if !uuidRegexp.MatchString(s.SubscriptionID) && !strings.HasPrefix(s.SubscriptionID, "$") {
		return fmt.Errorf("subscriptionId %q must be a UUID or a variable", s.SubscriptionID)
	}
	if len(s.ResourceIDs) == 0 {
		return errors.New("resourceIds must contain at least one resource ID")
	}
	for _, id := range s.ResourceIDs {
		if !resourceIDRegexp.MatchString(id) && !strings.HasPrefix(id, "$") {
			return fmt.Errorf("resourceId %q must start with '/' or be a variable", id)
		}
	}
	if len(s.MetricNamespace) == 0 {
		return errors.New("metricNamespace cannot be empty")
	}
	if len(s.MetricNames) == 0 {
		return errors.New("metricNames must contain at least one metric name")
	}
	for _, name := range s.MetricNames {
		if len(name) == 0 {
			return errors.New("metricNames cannot contain an empty value")
		}
	}
	for _, aggregation := range s.Aggregations {
		switch aggregation {
		case AggregationAverage, AggregationCount, AggregationMaximum, AggregationMinimum, AggregationTotal:
		default:
			return fmt.Errorf("unsupported aggregation %q", aggregation)
		}
	}
	if len(s.Interval) > 0 {
		if !intervalRegexp.MatchString(s.Interval) || s.Interval == "P" || strings.HasSuffix(s.Interval, "T") {
			return fmt.Errorf("interval %q must be a valid ISO8601 duration (e.g. PT1M)", s.Interval)
		}
	}
	if s.Top != nil && *s.Top <= 0 {
		return errors.New("top must be greater than 0")
	}
	return nil
}

func AzureMetricsBatch(subscriptionID string, resourceIDs []string, metricNamespace string, metricNames []string, options ...Option) query.Option {
	plugin, err := create(subscriptionID, resourceIDs, metricNamespace, metricNames, options...)
	return query.Option{
		Kind: pluginSpec.KindTimeSeriesQuery,
		Plugin: pluginSpec.Plugin{
			Kind: PluginKind,
			Spec: plugin,
		},
		Error: err,
	}
}
