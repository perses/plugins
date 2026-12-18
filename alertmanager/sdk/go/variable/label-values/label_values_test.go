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

package labelvalues

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/perses/perses/go-sdk/variable"
	list_variable "github.com/perses/perses/go-sdk/variable/list-variable"
	"github.com/perses/spec/go/dashboard"
	"gopkg.in/yaml.v3"
)

func TestAlertManagerLabelValues_Minimal(t *testing.T) {
	v, err := variable.New("severity", list_variable.List(AlertManagerLabelValues("severity")))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	listSpec, ok := v.Variable.Spec.Spec.(dashboard.ListVariableSpec)
	if !ok {
		t.Fatalf("expected dashboard.ListVariableSpec, got %T", v.Variable.Spec.Spec)
	}

	if listSpec.Plugin.Kind != PluginKind {
		t.Fatalf("expected plugin kind %q, got %q", PluginKind, listSpec.Plugin.Kind)
	}

	data, err := json.Marshal(listSpec.Plugin)
	if err != nil {
		t.Fatalf("failed to marshal plugin: %v", err)
	}

	expected := `{"kind":"AlertManagerLabelValuesVariable","spec":{"labelName":"severity"}}`
	if string(data) != expected {
		t.Fatalf("expected JSON %s, got %s", expected, string(data))
	}
}

func TestAlertManagerLabelValues_FullOptions(t *testing.T) {
	builder := &list_variable.Builder{}
	opt := AlertManagerLabelValues(
		"namespace",
		Datasource("am-prod"),
		Filters(`cluster="$cluster"`),
		AddFilter(`severity="critical"`),
		Active(true),
		Silenced(false),
		Inhibited(false),
		Unprocessed(false),
	)
	if err := opt(builder); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	spec, ok := builder.ListVariableSpec.Plugin.Spec.(Builder)
	if !ok {
		t.Fatalf("expected Builder spec, got %T", builder.ListVariableSpec.Plugin.Spec)
	}

	if spec.LabelName != "namespace" {
		t.Errorf("expected labelName %q, got %q", "namespace", spec.LabelName)
	}
	if spec.Datasource == nil || spec.Datasource.Static == nil ||
		spec.Datasource.Static.Kind != "AlertManagerDatasource" || spec.Datasource.Static.Name != "am-prod" {
		t.Errorf("unexpected datasource selector: %+v", spec.Datasource)
	}
	if len(spec.Filters) != 2 || spec.Filters[0] != `cluster="$cluster"` || spec.Filters[1] != `severity="critical"` {
		t.Errorf("unexpected filters: %+v", spec.Filters)
	}
	if spec.Active == nil || !*spec.Active {
		t.Errorf("expected active=true, got %v", spec.Active)
	}
	if spec.Silenced == nil || *spec.Silenced {
		t.Errorf("expected silenced=false, got %v", spec.Silenced)
	}
	if spec.Inhibited == nil || *spec.Inhibited {
		t.Errorf("expected inhibited=false, got %v", spec.Inhibited)
	}
	if spec.Unprocessed == nil || *spec.Unprocessed {
		t.Errorf("expected unprocessed=false, got %v", spec.Unprocessed)
	}

	jsonBytes, err := json.Marshal(builder.ListVariableSpec.Plugin)
	if err != nil {
		t.Fatalf("failed to marshal JSON: %v", err)
	}
	jsonStr := string(jsonBytes)
	for _, want := range []string{
		`"active":true`,
		`"silenced":false`,
		`"inhibited":false`,
		`"unprocessed":false`,
		`"filters":["cluster=\"$cluster\"","severity=\"critical\""]`,
	} {
		if !strings.Contains(jsonStr, want) {
			t.Errorf("expected JSON %s to contain %s", jsonStr, want)
		}
	}

	yamlBytes, err := yaml.Marshal(builder.ListVariableSpec.Plugin)
	if err != nil {
		t.Fatalf("failed to marshal YAML: %v", err)
	}
	yamlStr := string(yamlBytes)
	for _, want := range []string{"labelName: namespace", "silenced: false"} {
		if !strings.Contains(yamlStr, want) {
			t.Errorf("expected YAML %s to contain %s", yamlStr, want)
		}
	}
}

func TestAlertManagerLabelValues_EmptyLabelNameErrors(t *testing.T) {
	if _, err := variable.New("invalid", list_variable.List(AlertManagerLabelValues(""))); err == nil {
		t.Fatal("expected error for empty labelName, got nil")
	}
	if _, err := variable.New("invalid", list_variable.List(AlertManagerLabelValues("   "))); err == nil {
		t.Fatal("expected error for whitespace-only labelName, got nil")
	}
}

func TestAlertManagerLabelValues_FiltersDoesNotMutateCallerSlice(t *testing.T) {
	caller := make([]string, 1, 2)
	caller[0] = `region="eu-west-1"`

	builder := &list_variable.Builder{}
	if err := AlertManagerLabelValues("service", Filters(caller...), AddFilter(`team="core"`))(builder); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if len(caller) != 1 || caller[0] != `region="eu-west-1"` {
		t.Fatalf("caller slice was mutated: %+v", caller)
	}
	if caller[:2][1] != "" {
		t.Fatalf("caller backing array was mutated: %+v", caller[:2])
	}
}

func TestAlertManagerLabelValues_VariableDatasource(t *testing.T) {
	builder := &list_variable.Builder{}
	if err := AlertManagerLabelValues("severity", Datasource("$am_ds"))(builder); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	data, err := json.Marshal(builder.ListVariableSpec.Plugin)
	if err != nil {
		t.Fatalf("failed to marshal JSON: %v", err)
	}
	expected := `{"kind":"AlertManagerLabelValuesVariable","spec":{"datasource":"$am_ds","labelName":"severity"}}`
	if string(data) != expected {
		t.Fatalf("expected JSON %s, got %s", expected, string(data))
	}
}
