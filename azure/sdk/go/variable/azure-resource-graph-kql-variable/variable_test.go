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

package resourcegraphkqlvariable

import (
	"strings"
	"testing"
)

const validSubscription = "00000000-0000-0000-0000-000000000000"

func TestResourceGraphKQLVariableBuilder(t *testing.T) {
	builder, err := create(
		"Resources | project name",
		"name",
		Subscriptions(validSubscription, "$subscription"),
		LabelColumnName("displayName"),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if builder.KQLQuery != "Resources | project name" {
		t.Errorf("kqlQuery mismatch: %s", builder.KQLQuery)
	}
	if builder.ValueColumnName != "name" {
		t.Errorf("valueColumnName mismatch: %s", builder.ValueColumnName)
	}
	if builder.LabelColumnName != "displayName" {
		t.Errorf("labelColumnName mismatch: %s", builder.LabelColumnName)
	}
	if len(builder.Subscriptions) != 2 {
		t.Errorf("subscriptions mismatch: %v", builder.Subscriptions)
	}
}

func TestRequiresKQLQuery(t *testing.T) {
	_, err := create("", "name")
	if err == nil {
		t.Fatal("expected an error when kqlQuery is empty")
	}
	if !strings.Contains(err.Error(), "kqlQuery cannot be empty") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRequiresValueColumnName(t *testing.T) {
	_, err := create("Resources", "")
	if err == nil {
		t.Fatal("expected an error when valueColumnName is empty")
	}
	if !strings.Contains(err.Error(), "valueColumnName cannot be empty") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRejectsInvalidSubscription(t *testing.T) {
	_, err := create("Resources", "name", Subscriptions("not-a-uuid"))
	if err == nil {
		t.Fatal("expected an error when a subscription is not a UUID or a variable")
	}
	if !strings.Contains(err.Error(), "must be a UUID or a variable") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRejectsSubscriptionsAndManagementGroups(t *testing.T) {
	_, err := create("Resources", "name", Subscriptions(validSubscription), ManagementGroups("mg-1"))
	if err == nil {
		t.Fatal("expected an error when both subscriptions and management groups are set")
	}
	if !strings.Contains(err.Error(), "mutually exclusive") {
		t.Errorf("unexpected error: %v", err)
	}
}
