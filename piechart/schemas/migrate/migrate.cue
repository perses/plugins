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

package migrate

import (
	commonMigrate "github.com/perses/shared/cue/common/migrate"
)

#grafanaType: "piechart"
#panel:       _

kind: "PieChart"
spec: {

	calculation: *commonMigrate.#mapping.calc[#panel.options.reduceOptions.calcs[0]] | commonMigrate.#defaultCalc // only consider [0] here as Perses's PieChart doesn't support individual calcs

	#unit: *commonMigrate.#mapping.unit[#panel.fieldConfig.defaults.unit] | null
	if #unit != null {
		format: unit: #unit...
	}
	#decimal: [
		if #panel.fieldConfig.defaults.decimals != _|_ {#panel.fieldConfig.defaults.decimals},
		if #panel.fieldConfig.defaults.decimal != _|_ {#panel.fieldConfig.defaults.decimal},
		null,
	][0]
	if #decimal != null {
		format: {
			decimalPlaces: #decimal
			if #unit == null {
				unit: "decimal"
			}
		}
	}

	#showLegend: *#panel.options.legend.showLegend | true
	if #panel.options.legend != _|_ if #showLegend {
		legend: {
			position: *(#panel.options.legend.placement & "right") | "bottom"
			mode:     *(#panel.options.legend.displayMode & "table") | "list"
		}
	}

	#showLabels: *#panel.options.displayLabels | null
	if #showLabels != null {
		showLabels: true
	}

	visual: {
		#colorMode: *#panel.fieldConfig.defaults.color.mode | null
		if #colorMode == "shades" {
			#mappedColor: *commonMigrate.#mapping.color[#panel.fieldConfig.defaults.color.fixedColor] | "#555555"
			colorPalette: [#mappedColor]
		}

		outerRadius: 100
	}
}
