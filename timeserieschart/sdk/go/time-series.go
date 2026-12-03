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

package timeseries

import (
	"encoding/json"

	"github.com/perses/perses/go-sdk/common"
	"github.com/perses/perses/go-sdk/panel"
)

const PluginKind = "TimeSeriesChart"

type LegendPosition string

const (
	BottomPosition LegendPosition = "bottom"
	RightPosition  LegendPosition = "right"
)

type LegendMode string

const (
	ListMode  LegendMode = "list"
	TableMode LegendMode = "table"
)

type LegendSize string

const (
	SmallSize  LegendSize = "small"
	MediumSize LegendSize = "medium"
)

type Legend struct {
	Position LegendPosition       `json:"position" yaml:"position"`
	Mode     LegendMode           `json:"mode,omitempty" yaml:"mode,omitempty"`
	Size     LegendSize           `json:"size,omitempty" yaml:"size,omitempty"`
	Values   []common.Calculation `json:"values,omitempty" yaml:"values,omitempty"`
}

type Tooltip struct {
	EnablePinning bool `json:"enablePinning,omitempty" yaml:"enablePinning,omitempty"`
}

type PaletteMode string

const (
	AutoMode        PaletteMode = "auto"
	CategoricalMode PaletteMode = "categorical"
)

type CategoricalPaletteName string

const (
	Category10Palette CategoricalPaletteName = "category10"
	Tableau10Palette  CategoricalPaletteName = "tableau10"
	Set1Palette       CategoricalPaletteName = "set1"
	Set2Palette       CategoricalPaletteName = "set2"
	Set3Palette       CategoricalPaletteName = "set3"
	Dark2Palette      CategoricalPaletteName = "dark2"
)

type Palette struct {
	Mode PaletteMode            `json:"mode" yaml:"mode"`
	Name CategoricalPaletteName `json:"name,omitempty" yaml:"name,omitempty"`
}

type VisualDisplay string

const (
	LineDisplay VisualDisplay = "line"
	BarDisplay  VisualDisplay = "bar"
)

type VisualShowPoints string

const (
	AutoShowPoints   VisualShowPoints = "auto"
	AlwaysShowPoints VisualShowPoints = "always"
)

type VisualStack string

const (
	AllStack        VisualStack = "all"
	PercentageStack VisualStack = "percent"
)

type Visual struct {
	Display      VisualDisplay    `json:"display,omitempty" yaml:"display,omitempty"`
	LineWidth    float64          `json:"lineWidth,omitempty" yaml:"lineWidth,omitempty"`
	AreaOpacity  float64          `json:"areaOpacity,omitempty" yaml:"areaOpacity,omitempty"`
	ShowPoints   VisualShowPoints `json:"showPoints,omitempty" yaml:"showPoints,omitempty"`
	Palette      *Palette         `json:"palette,omitempty" yaml:"palette,omitempty"`
	PointRadius  float64          `json:"pointRadius,omitempty" yaml:"pointRadius,omitempty"`
	Stack        VisualStack      `json:"stack,omitempty" yaml:"stack,omitempty"`
	ConnectNulls bool             `json:"connectNulls,omitempty" yaml:"connectNulls,omitempty"`
}

type YAxis struct {
	Show             bool           `json:"show,omitempty" yaml:"show,omitempty"`
	Label            string         `json:"label,omitempty" yaml:"label,omitempty"`
	Format           *common.Format `json:"format,omitempty" yaml:"format,omitempty"`
	Min              float64        `json:"min,omitempty" yaml:"min,omitempty"`
	Max              float64        `json:"max,omitempty" yaml:"max,omitempty"`
	LogBase          uint           `json:"logBase,omitempty" yaml:"logBase,omitempty"`
	AxisCenteredZero bool           `json:"axisCenteredZero,omitempty" yaml:"axisCenteredZero,omitempty"`
}

type PluginSpec struct {
	Legend        *Legend              `json:"legend,omitempty" yaml:"legend,omitempty"`
	Tooltip       *Tooltip             `json:"tooltip,omitempty" yaml:"tooltip,omitempty"`
	YAxis         *YAxis               `json:"yAxis,omitempty" yaml:"yAxis,omitempty"`
	Thresholds    *common.Thresholds   `json:"thresholds,omitempty" yaml:"thresholds,omitempty"`
	Visual        *Visual              `json:"visual,omitempty" yaml:"visual,omitempty"`
	QuerySettings *[]QuerySettingsItem `json:"querySettings,omitempty" yaml:"querySettings,omitempty"`
}

type ColorMode string

const (
	FixedMode       ColorMode = "fixed"
	FixedSingleMode ColorMode = "fixed-single"
	SeriesMode      ColorMode = "series"
)

type SeriesColorMatcherType string

const (
	NameMatcherType  SeriesColorMatcherType = "name"
	LabelMatcherType SeriesColorMatcherType = "label"
)

type SeriesColorMatcher struct {
	Type  SeriesColorMatcherType `json:"type" yaml:"type"`
	Name  string                 `json:"name,omitempty" yaml:"name,omitempty"`
	Value string                 `json:"value,omitempty" yaml:"value,omitempty"`
	Regex bool                   `json:"regex,omitempty" yaml:"regex,omitempty"`
}

type nameSeriesColorMatcher struct {
	Type  SeriesColorMatcherType `json:"type" yaml:"type"`
	Value string                 `json:"value" yaml:"value"`
	Regex bool                   `json:"regex,omitempty" yaml:"regex,omitempty"`
}

type labelSeriesColorMatcher struct {
	Type  SeriesColorMatcherType `json:"type" yaml:"type"`
	Name  string                 `json:"name" yaml:"name"`
	Value string                 `json:"value" yaml:"value"`
}

func (matcher SeriesColorMatcher) MarshalJSON() ([]byte, error) {
	switch matcher.Type {
	case NameMatcherType:
		return json.Marshal(nameSeriesColorMatcher{
			Type:  matcher.Type,
			Value: matcher.Value,
			Regex: matcher.Regex,
		})
	case LabelMatcherType:
		return json.Marshal(labelSeriesColorMatcher{
			Type:  matcher.Type,
			Name:  matcher.Name,
			Value: matcher.Value,
		})
	default:
		type seriesColorMatcherAlias SeriesColorMatcher
		return json.Marshal(seriesColorMatcherAlias(matcher))
	}
}

func (matcher SeriesColorMatcher) MarshalYAML() (any, error) {
	switch matcher.Type {
	case NameMatcherType:
		return nameSeriesColorMatcher{
			Type:  matcher.Type,
			Value: matcher.Value,
			Regex: matcher.Regex,
		}, nil
	case LabelMatcherType:
		return labelSeriesColorMatcher{
			Type:  matcher.Type,
			Name:  matcher.Name,
			Value: matcher.Value,
		}, nil
	default:
		type seriesColorMatcherAlias SeriesColorMatcher
		return seriesColorMatcherAlias(matcher), nil
	}
}

type SeriesColor struct {
	Matcher    SeriesColorMatcher `json:"matcher" yaml:"matcher"`
	ColorValue string             `json:"colorValue" yaml:"colorValue"`
}

type QuerySettingsItem struct {
	QueryIndex   uint           `json:"queryIndex" yaml:"queryIndex"`
	ColorMode    ColorMode      `json:"colorMode,omitempty" yaml:"colorMode,omitempty"`
	ColorValue   string         `json:"colorValue,omitempty" yaml:"colorValue,omitempty"`
	SeriesColors []SeriesColor  `json:"seriesColors,omitempty" yaml:"seriesColors,omitempty"`
	LineStyle    string         `json:"lineStyle,omitempty" yaml:"lineStyle,omitempty"`
	AreaOpacity  float64        `json:"areaOpacity,omitempty" yaml:"areaOpacity,omitempty"`
	Format       *common.Format `json:"format,omitempty" yaml:"format,omitempty"`
	// NegativeY, when true, renders the query's series below the X axis (values
	// are negated for display only; legend calculations and CSV export keep the
	// original values).
	NegativeY bool  `json:"negativeY,omitempty" yaml:"negativeY,omitempty"`
	Stack     *bool `json:"stack,omitempty" yaml:"stack,omitempty"`
}

type Option func(plugin *Builder) error

func create(options ...Option) (Builder, error) {
	builder := &Builder{
		PluginSpec: PluginSpec{},
	}

	for _, opt := range options {
		if err := opt(builder); err != nil {
			return *builder, err
		}
	}

	return *builder, nil
}

type Builder struct {
	PluginSpec `json:",inline" yaml:",inline"`
}

func Chart(options ...Option) panel.Option {
	return func(builder *panel.Builder) error {
		plugin, err := create(options...)
		if err != nil {
			return err
		}

		builder.Spec.Plugin.Kind = PluginKind
		builder.Spec.Plugin.Spec = plugin.PluginSpec
		return nil
	}
}
