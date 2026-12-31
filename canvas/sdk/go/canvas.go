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

package canvas

import (
	"github.com/perses/perses/go-sdk/common"
	"github.com/perses/perses/go-sdk/panel"
)

const PluginKind = "Canvas"

type LabelPosition string

const (
	AbovePosition  LabelPosition = "above"
	BelowPosition  LabelPosition = "below"
	LeftPosition   LabelPosition = "left"
	RightPosition  LabelPosition = "right"
	CenterPosition LabelPosition = "center"
)

type AnchorPoint string

const (
	AnchorN  AnchorPoint = "n"
	AnchorS  AnchorPoint = "s"
	AnchorE  AnchorPoint = "e"
	AnchorW  AnchorPoint = "w"
	AnchorNW AnchorPoint = "nw"
	AnchorNE AnchorPoint = "ne"
	AnchorSW AnchorPoint = "sw"
	AnchorSE AnchorPoint = "se"
)

type NodeKind string

const (
	RectangleKind NodeKind = "rectangle"
	IconKind      NodeKind = "icon"
	TextKind      NodeKind = "text"
)

type ColorMode string

const (
	ThresholdColorMode ColorMode = "threshold"
	FixedColorMode     ColorMode = "fixed"
)

type ThicknessMode string

const (
	FixedThicknessMode     ThicknessMode = "fixed"
	ThresholdThicknessMode ThicknessMode = "threshold"
)

type SizeMode string

const (
	FixedSizeMode     SizeMode = "fixed"
	ThresholdSizeMode SizeMode = "threshold"
)

type ImageFit string

const (
	CoverImageFit   ImageFit = "cover"
	ContainImageFit ImageFit = "contain"
	StretchImageFit ImageFit = "stretch"
)

type Point struct {
	X float64 `json:"x" yaml:"x"`
	Y float64 `json:"y" yaml:"y"`
}

type NodeSpec struct {
	ID              string        `json:"id" yaml:"id"`
	Position        Point         `json:"position" yaml:"position"`
	Width           float64       `json:"width" yaml:"width"`
	Height          float64       `json:"height" yaml:"height"`
	Kind            NodeKind      `json:"kind" yaml:"kind"`
	Label           string        `json:"label,omitempty" yaml:"label,omitempty"`
	LabelPosition   LabelPosition `json:"labelPosition,omitempty" yaml:"labelPosition,omitempty"`
	LabelPadding    float64       `json:"labelPadding,omitempty" yaml:"labelPadding,omitempty"`
	Icon            string        `json:"icon,omitempty" yaml:"icon,omitempty"`
	URL             string        `json:"url,omitempty" yaml:"url,omitempty"`
	Background      string        `json:"background,omitempty" yaml:"background,omitempty"`
	BackgroundImage string        `json:"backgroundImage,omitempty" yaml:"backgroundImage,omitempty"`
	QueryIndex      *uint         `json:"queryIndex,omitempty" yaml:"queryIndex,omitempty"`
	ColorMode       ColorMode     `json:"colorMode,omitempty" yaml:"colorMode,omitempty"`
	// Color is a hex color string (e.g. "#ff0000").
	Color    string   `json:"color,omitempty" yaml:"color,omitempty"`
	SizeMode SizeMode `json:"sizeMode,omitempty" yaml:"sizeMode,omitempty"`
}

type EdgeSpec struct {
	ID                  string        `json:"id" yaml:"id"`
	Name                string        `json:"name,omitempty" yaml:"name,omitempty"`
	Source              string        `json:"source" yaml:"source"`
	Target              *string       `json:"target,omitempty" yaml:"target,omitempty"`
	SourceAnchor        AnchorPoint   `json:"sourceAnchor,omitempty" yaml:"sourceAnchor,omitempty"`
	TargetAnchor        AnchorPoint   `json:"targetAnchor,omitempty" yaml:"targetAnchor,omitempty"`
	FreeEndpoint        *Point        `json:"freeEndpoint,omitempty" yaml:"freeEndpoint,omitempty"`
	Bidirectional       bool          `json:"bidirectional,omitempty" yaml:"bidirectional,omitempty"`
	ThicknessMode       ThicknessMode `json:"thicknessMode,omitempty" yaml:"thicknessMode,omitempty"`
	StrokeWidth         *float64      `json:"strokeWidth,omitempty" yaml:"strokeWidth,omitempty"`
	SourceQueryIndex    *uint         `json:"sourceQueryIndex,omitempty" yaml:"sourceQueryIndex,omitempty"`
	TargetQueryIndex    *uint         `json:"targetQueryIndex,omitempty" yaml:"targetQueryIndex,omitempty"`
	SourceLabelTemplate string        `json:"sourceLabelTemplate,omitempty" yaml:"sourceLabelTemplate,omitempty"`
	TargetLabelTemplate string        `json:"targetLabelTemplate,omitempty" yaml:"targetLabelTemplate,omitempty"`
}

type BackgroundSpec struct {
	ID       string   `json:"id" yaml:"id"`
	Name     string   `json:"name,omitempty" yaml:"name,omitempty"`
	Position Point    `json:"position" yaml:"position"`
	Width    float64  `json:"width" yaml:"width"`
	Height   float64  `json:"height" yaml:"height"`
	Color    string   `json:"color,omitempty" yaml:"color,omitempty"`
	Opacity  *float64 `json:"opacity,omitempty" yaml:"opacity,omitempty"`
	Image    string   `json:"image,omitempty" yaml:"image,omitempty"`
	ImageFit ImageFit `json:"imageFit,omitempty" yaml:"imageFit,omitempty"`
	Global   bool     `json:"global,omitempty" yaml:"global,omitempty"`
}

type EdgeThresholdStep struct {
	Value       float64 `json:"value" yaml:"value"`
	StrokeWidth float64 `json:"strokeWidth" yaml:"strokeWidth"`
}

type NodeThresholdStep struct {
	Value float64 `json:"value" yaml:"value"`
	// Scale multiplies the node's base width/height.
	Scale float64 `json:"scale" yaml:"scale"`
}

type QueryColorSettings struct {
	QueryIndex uint      `json:"queryIndex" yaml:"queryIndex"`
	ColorMode  ColorMode `json:"colorMode" yaml:"colorMode"`
	ColorValue string    `json:"colorValue" yaml:"colorValue"`
}

// GraphGenerationSpec configures the data-driven graph mode. When Enabled, the panel derives nodes
// and edges live from query results and lays them out automatically; graph structure is inferred
// from series labels.
type GraphGenerationSpec struct {
	Enabled           bool   `json:"enabled,omitempty" yaml:"enabled,omitempty"`
	NodeQueryIndex    uint   `json:"nodeQueryIndex" yaml:"nodeQueryIndex"`
	NodeIDLabel       string `json:"nodeIdLabel" yaml:"nodeIdLabel"`
	NodeLabelTemplate string `json:"nodeLabelTemplate,omitempty" yaml:"nodeLabelTemplate,omitempty"`
	EdgeQueryIndex    *uint  `json:"edgeQueryIndex,omitempty" yaml:"edgeQueryIndex,omitempty"`
	EdgeSourceLabel   string `json:"edgeSourceLabel,omitempty" yaml:"edgeSourceLabel,omitempty"`
	EdgeTargetLabel   string `json:"edgeTargetLabel,omitempty" yaml:"edgeTargetLabel,omitempty"`
	EdgeLabelTemplate string `json:"edgeLabelTemplate,omitempty" yaml:"edgeLabelTemplate,omitempty"`
	Bidirectional     bool   `json:"bidirectional,omitempty" yaml:"bidirectional,omitempty"`
}

type PluginSpec struct {
	Thresholds             *common.Thresholds   `json:"thresholds,omitempty" yaml:"thresholds,omitempty"`
	EdgeThresholds         *common.Thresholds   `json:"edgeThresholds,omitempty" yaml:"edgeThresholds,omitempty"`
	Format                 *common.Format       `json:"format,omitempty" yaml:"format,omitempty"`
	EdgeFormat             *common.Format       `json:"edgeFormat,omitempty" yaml:"edgeFormat,omitempty"`
	EdgeThresholdWidths    []EdgeThresholdStep  `json:"edgeThresholdWidths,omitempty" yaml:"edgeThresholdWidths,omitempty"`
	EdgeDefaultStrokeWidth *float64             `json:"edgeDefaultStrokeWidth,omitempty" yaml:"edgeDefaultStrokeWidth,omitempty"`
	NodeThresholdSizes     []NodeThresholdStep  `json:"nodeThresholdSizes,omitempty" yaml:"nodeThresholdSizes,omitempty"`
	NodeDefaultSize        *float64             `json:"nodeDefaultSize,omitempty" yaml:"nodeDefaultSize,omitempty"`
	QuerySettings          []QueryColorSettings `json:"querySettings,omitempty" yaml:"querySettings,omitempty"`
	Backgrounds            []BackgroundSpec     `json:"backgrounds,omitempty" yaml:"backgrounds,omitempty"`
	Nodes                  []NodeSpec           `json:"nodes,omitempty" yaml:"nodes,omitempty"`
	Edges                  []EdgeSpec           `json:"edges,omitempty" yaml:"edges,omitempty"`
	GraphGeneration        *GraphGenerationSpec `json:"graphGeneration,omitempty" yaml:"graphGeneration,omitempty"`
}

type Option func(plugin *Builder) error

type Builder struct {
	PluginSpec `json:",inline" yaml:",inline"`
}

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

// WithGraphGeneration enables the data-driven graph mode, deriving nodes and edges from query
// results instead of a manually authored graph.
func WithGraphGeneration(spec GraphGenerationSpec) Option {
	return func(builder *Builder) error {
		builder.GraphGeneration = &spec
		return nil
	}
}

// WithThresholds sets the color scheme applied to nodes.
func WithThresholds(thresholds common.Thresholds) Option {
	return func(builder *Builder) error {
		builder.Thresholds = &thresholds
		return nil
	}
}

// WithEdgeThresholds sets a color scheme applied to edges. When unset, edges fall back to the node
// thresholds configured with WithThresholds.
func WithEdgeThresholds(thresholds common.Thresholds) Option {
	return func(builder *Builder) error {
		builder.EdgeThresholds = &thresholds
		return nil
	}
}

// WithEdgeFormat sets the format applied to edge values (labels and the edge legend). When unset,
// edges fall back to the panel format.
func WithEdgeFormat(format common.Format) Option {
	return func(builder *Builder) error {
		builder.EdgeFormat = &format
		return nil
	}
}

// WithNodeThresholdSizes scales nodes by their bound value. Each step's Scale multiplies the node's
// base width/height when the value reaches the step's Value. Only applies to nodes whose SizeMode is
// "threshold" (generated nodes set this automatically).
func WithNodeThresholdSizes(steps ...NodeThresholdStep) Option {
	return func(builder *Builder) error {
		builder.NodeThresholdSizes = steps
		return nil
	}
}

// WithNodeDefaultSize sets the base width/height (px) for generated nodes, which the node-size
// thresholds scale. Defaults to 48 when unset.
func WithNodeDefaultSize(size float64) Option {
	return func(builder *Builder) error {
		builder.NodeDefaultSize = &size
		return nil
	}
}
