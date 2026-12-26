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

package gauge

import (
	"github.com/perses/perses/go-sdk/common"
	"github.com/perses/perses/go-sdk/panel"
)

const PluginKind = "GaugeChart"

// GaugeMode represents the visualization mode of the gauge chart.
type GaugeMode string

const (
	ModeClassic GaugeMode = "classic"
	ModeRing    GaugeMode = "ring"
)

// RingLayout represents the layout mode for ring visualization.
type RingLayout string

const (
	RingLayoutStack      RingLayout = "stack"
	RingLayoutConcentric RingLayout = "concentric"
)

// RingSpec contains configuration for ring mode visualization.
type RingSpec struct {
	Layout         RingLayout `json:"layout,omitempty" yaml:"layout,omitempty"`
	ShowThresholds *bool      `json:"showThresholds,omitempty" yaml:"showThresholds,omitempty"`
	StartAngle     *float64   `json:"startAngle,omitempty" yaml:"startAngle,omitempty"`
	EndAngle       *float64   `json:"endAngle,omitempty" yaml:"endAngle,omitempty"`
	Thickness      *float64   `json:"thickness,omitempty" yaml:"thickness,omitempty"`
	RoundCap       *bool      `json:"roundCap,omitempty" yaml:"roundCap,omitempty"`
}

type PluginSpec struct {
	Calculation common.Calculation `json:"calculation" yaml:"calculation"`
	Format      *common.Format     `json:"format,omitempty" yaml:"format,omitempty"`
	Thresholds  *common.Thresholds `json:"thresholds,omitempty" yaml:"thresholds,omitempty"`
	Max         float64            `json:"max,omitempty" yaml:"max,omitempty"`
	Legend      *LegendSpec        `json:"legend,omitempty" yaml:"legend,omitempty"`
	Mode        GaugeMode          `json:"mode,omitempty" yaml:"mode,omitempty"`
	Ring        *RingSpec          `json:"ring,omitempty" yaml:"ring,omitempty"`
}

type LegendSpec struct {
	Show bool `json:"show" yaml:"show"`
}

type Option func(plugin *Builder) error

type Builder struct {
	PluginSpec `json:",inline" yaml:",inline"`
}

func create(options ...Option) (Builder, error) {
	builder := &Builder{
		PluginSpec: PluginSpec{},
	}

	defaults := []Option{
		Calculation(common.LastCalculation),
	}

	for _, opt := range append(defaults, options...) {
		if err := opt(builder); err != nil {
			return *builder, err
		}
	}

	return *builder, nil
}

func Chart(options ...Option) panel.Option {
	return func(builder *panel.Builder) error {
		r, err := create(options...)
		if err != nil {
			return err
		}
		builder.Spec.Plugin.Kind = PluginKind
		builder.Spec.Plugin.Spec = r.PluginSpec
		return nil
	}
}
