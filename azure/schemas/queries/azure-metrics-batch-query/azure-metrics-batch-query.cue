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

package model

import (
	"strings"
	"list"
	"github.com/perses/shared/cue/common"
	azureMetricsDs "github.com/perses/plugins/azure/schemas/datasources/azure-regional-metrics-datasource:model"
)

kind: "AzureMetricsBatchQuery"
spec: close(__closeAll({
	azureMetricsDs.#selector...
	subscriptionId:  =~#uuidRegex | =~common.#variableSyntaxRegex
	resourceIds:     [...=~#resourceIdRegex | =~common.#variableSyntaxRegex] & list.MinItems(1)
	metricNamespace: strings.MinRunes(1)
	metricNames:     [...strings.MinRunes(1)] & list.MinItems(1)
	aggregations?:   [...#aggregationsEnum]
	filter?:         strings.MinRunes(1) | =~common.#variableSyntaxRegex
	interval?:       =~#intervalRegex & !="P" & !~"T$"
	singlePoint?:    bool
	flattenMetrics?: bool
	top?:            int & >0
	orderBy?:        strings.MinRunes(1)
	rollupBy?:       strings.MinRunes(1)
}))

#intervalRegex:    "^P(\\d+Y)?(\\d+M)?(\\d+D)?(T(\\d+H)?(\\d+M)?(\\d+S)?)?$"
#uuidRegex:        "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
#resourceIdRegex:  "^/.+$"
#aggregationsEnum: "average" | "count" | "maximum" | "minimum" | "total"
