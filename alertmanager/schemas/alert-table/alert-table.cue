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
)

kind: "AlertTable"
spec: close({
	defaultGroupBy?: [...string]
	columns?: [...close({
		name:           string
		header?:        string
		enableSorting?: bool
		sort?:          "asc" | "desc"
		sortMode?:      "alphabetical" | "numeric" | "severity" | "status"
	})]
	deduplication?: close({
		mode:    "none" | "fingerprint" | "labels"
		labels?: [...string]
	})
	allowedActions?:       [...("silence" | "runbook" | "source")]
	runbookAnnotationKey?: string
	labelColorMappings?: [...close({
		labelKey: string
		mode:     "auto" | "severity" | "manual"
		overrides?: [...close({
			value:   string
			isRegex: bool
			color:   string
		})]
	})]
	showLabels?:    bool
	visibleLabels?: [...strings.MinRunes(1)]
	hiddenLabels?:  [...strings.MinRunes(1)]
	links?: [...close({
		name:        string
		url:         common.#linkURL & strings.MinRunes(1)
		openNewTab?: bool
	})]
})
