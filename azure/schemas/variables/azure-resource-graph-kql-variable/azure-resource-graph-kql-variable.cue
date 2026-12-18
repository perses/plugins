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
	azureResourceDs "github.com/perses/plugins/azure/schemas/datasources/azure-resource-manager-datasource:model"
)

kind: "AzureResourceGraphKqlVariable"
spec: close(__closeAll({
	azureResourceDs.#selector...
	kqlQuery:          strings.MinRunes(1) | =~common.#variableSyntaxRegex
	subscriptions?:    [...=~#uuidRegex | =~common.#variableSyntaxRegex] & list.MinItems(1)
	managementGroups?: [...strings.MinRunes(1) | =~common.#variableSyntaxRegex] & list.MinItems(1)
	// subscriptions and managementGroups are mutually exclusive
	if subscriptions != _|_ && managementGroups != _|_ {
		_|_
	}
	labelColumnName?: strings.MinRunes(1)
	valueColumnName:  strings.MinRunes(1)
}))

#uuidRegex: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
