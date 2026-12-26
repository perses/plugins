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
	ds "github.com/perses/plugins/influxdb/schemas/datasources/influxdb-datasource:model"
)

kind: "InfluxDBTimeSeriesQuery"
spec: close(__closeAll({
	ds.#selector...
	query:             strings.MinRunes(1)
	queryLanguage?:    "influxql" | "sql" | "flux"
	seriesNameFormat?: string
	timeColumn?:       string
	valueColumns?:     [...string]
	labelColumns?:     [...string]
	minStep?:          int & >0
}))
