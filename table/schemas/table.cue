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

package model

import (
	"strings"
	"github.com/perses/shared/cue/common"
	pluginSpec "github.com/perses/spec/cue/plugin"
)

kind: "Table"
spec: #spec

#spec: {
	density?:             "compact" | "standard" | "comfortable"
	defaultColumnWidth?:  "auto" | number
	defaultColumnHeight?: "auto" | number
	defaultColumnHidden?: bool
	pagination?:          bool
	enableFiltering?:     bool
	enableSorting?:       bool
	columnSettings?:      [...#columnSettings]
	cellSettings?:        [...#cellSettings]
	transforms?:          [...common.#transform]
	selection?:           common.#selection
	actions?:             common.#actions
}

#columnSettings: {
	name:               strings.MinRunes(1)
	header?:            string
	headerDescription?: string
	cellDescription?:   string
	plugin?:            pluginSpec.#Plugin
	format?:            common.#format
	align?:             "left" | "center" | "right"
	enableSorting?:     bool
	sort?:              "asc" | "desc"
	width?:             number | "auto"
	hide?:              bool
	cellSettings?:      [...#cellSettings]
	tags?: {
		delimiter?: strings.MinRunes(1)
		colorMode?: "auto" | "palette" | "manual"
		// defaultColor is only used (and allowed) with the manual color mode
		if colorMode != _|_ if colorMode == "manual" {
			defaultColor?: =~"^#(?:[0-9a-fA-F]{3}){1,2}$"
		}
	}
	dataLink?: {
		url:        common.#linkURL
		title?:     string
		openNewTab: bool
	}
}

#valueCondition: {
	kind: "Value"
	spec: {
		value: strings.MinRunes(1)
	}
}

#rangeCondition: {
	kind: "Range"
	spec: {
		min?: number
		max?: number
		if min != _|_ {
			max?: >=min
		}
	}
}

#regexCondition: {
	kind: "Regex"
	spec: {
		expr: strings.MinRunes(1)
	}
}

#miscCondition: {
	kind: "Misc"
	spec: {
		value: "empty" | "null" | "NaN" | "true" | "false"
	}
}

#condition: {
	#valueCondition | #rangeCondition | #regexCondition | #miscCondition
}

#cellSettings: {
	condition:        #condition
	text?:            string
	prefix?:          string
	suffix?:          string
	textColor?:       =~"^#(?:[0-9a-fA-F]{3}){1,2}$"
	backgroundColor?: =~"^#(?:[0-9a-fA-F]{3}){1,2}$"
}
