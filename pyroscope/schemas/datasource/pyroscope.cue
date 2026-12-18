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
	"github.com/perses/spec/cue/datasource"
)

#kind: "PyroscopeDatasource"

kind: #kind
spec: #spec

#spec: {
	datasource.#HTTPDatasourceSpec...
	minStep?: =~#durationRegex
}

#durationRegex: "^(\\d+y)?(\\d+w)?(\\d+d)?(\\d+h)?(\\d+m)?(\\d+s)?(\\d+ms)?$"

#selector: =~common.#variableSyntaxRegex | close({
	kind!: #kind
	name?: string
})
