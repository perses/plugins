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
	"github.com/perses/shared/cue/common"
)

kind: "GaugeChart"
spec: close({
	calculation: common.#calculation
	format?:     common.#format
	thresholds?: common.#thresholds
	max?:        number // determines end value of last threshold color segment when unit is not a percent
	legend?:     #legend
	mode?:       "classic" | "ring"
	ring?:       #ring
})

#legend: {
	show?: bool | *true
}

#ring: close({
	layout?:         "stack" | "concentric"
	showThresholds?: bool
	startAngle?:     number
	endAngle?:       number
	thickness?:      number & >0 // width of each ring, in pixels
	roundCap?:       bool

	// equal angles would draw an empty arc
	if startAngle != _|_ && endAngle != _|_ {
		_angles: startAngle & !=endAngle
	}
})
