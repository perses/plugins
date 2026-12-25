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
	"github.com/perses/spec/cue/datasource"
)

#kind: "InfluxDBDatasource"

kind: #kind
spec: __closeAll({
	datasource.#HTTPDatasourceSpec...
	_v1 | _v3
})

// The version has to be written: without it, the schema would complete the one the other fields match
_v1: {
	version!: "v1"
	database: strings.MinRunes(1)
}

_v3: {
	version!:      "v3"
	bucket:        strings.MinRunes(1)
	organization?: string
}

#selector: common.#datasourceSelector & {_kind: #kind}
