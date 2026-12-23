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

package panel

import (
	"encoding/json"
	"testing"

	persespanel "github.com/perses/perses/go-sdk/panel"
)

func TestAlertTableOptions(t *testing.T) {
	openNewTabTrue := true
	openNewTabFalse := false
	enableSortingFalse := false

	builder, err := persespanel.New(
		"Alerts",
		AlertTable(
			DefaultGroupBy("alertname", "namespace"),
			Columns(ColumnDefinition{
				Name:          "severity",
				Header:        "Severity",
				EnableSorting: &enableSortingFalse,
				Sort:          AscSort,
				SortMode:      SeveritySort,
			}),
			Deduplication(DeduplicationConfig{
				Mode:   DeduplicationLabels,
				Labels: []string{"alertname", "instance"},
			}),
			AllowedActions(SilenceAction, RunbookAction, SourceAction),
			RunbookAnnotationKey("playbook_url"),
			LabelColorMappings(LabelColorMapping{
				LabelKey: "severity",
				Mode:     SeverityColorMode,
				Overrides: []LabelColorOverride{
					{Value: "page", IsRegex: false, Color: "#d32f2f"},
				},
			}),
			ShowLabels(false),
			VisibleLabels("cluster", "region"),
			HiddenLabels("prometheus", "replica"),
			Links(
				AlertLink{
					Name:       "Logs",
					URL:        "https://logs.example.com?pod=${labels.pod}",
					OpenNewTab: &openNewTabTrue,
				},
				AlertLink{
					Name:       "Dashboard",
					URL:        "/projects/obs/dashboards/overview",
					OpenNewTab: &openNewTabFalse,
				},
				AlertLink{
					Name: "Default Tab",
					URL:  "https://example.com/${alertname}",
				},
			),
		),
	)
	if err != nil {
		t.Fatalf("unexpected error building AlertTable panel: %v", err)
	}

	if builder.Spec.Plugin.Kind != PluginKind {
		t.Fatalf("expected plugin kind %q, got %q", PluginKind, builder.Spec.Plugin.Kind)
	}

	spec, ok := builder.Spec.Plugin.Spec.(PluginSpec)
	if !ok {
		t.Fatalf("expected PluginSpec, got %T", builder.Spec.Plugin.Spec)
	}

	if spec.ShowLabels == nil || *spec.ShowLabels {
		t.Fatalf("expected ShowLabels to be false, got %v", spec.ShowLabels)
	}

	if len(spec.VisibleLabels) != 2 || spec.VisibleLabels[0] != "cluster" || spec.VisibleLabels[1] != "region" {
		t.Fatalf("unexpected VisibleLabels: %v", spec.VisibleLabels)
	}

	if len(spec.HiddenLabels) != 2 || spec.HiddenLabels[0] != "prometheus" || spec.HiddenLabels[1] != "replica" {
		t.Fatalf("unexpected HiddenLabels: %v", spec.HiddenLabels)
	}

	if spec.AllowedActions == nil || len(*spec.AllowedActions) != 3 || (*spec.AllowedActions)[2] != SourceAction {
		t.Fatalf("unexpected AllowedActions: %v", spec.AllowedActions)
	}

	if spec.RunbookAnnotationKey != "playbook_url" {
		t.Fatalf("unexpected RunbookAnnotationKey: %q", spec.RunbookAnnotationKey)
	}

	raw, err := json.Marshal(spec)
	if err != nil {
		t.Fatalf("failed to marshal PluginSpec: %v", err)
	}

	var decoded map[string]any
	if err := json.Unmarshal(raw, &decoded); err != nil {
		t.Fatalf("failed to unmarshal PluginSpec JSON: %v", err)
	}

	if decoded["showLabels"] != false {
		t.Fatalf("expected JSON showLabels=false, got %v", decoded["showLabels"])
	}

	links, ok := decoded["links"].([]any)
	if !ok || len(links) != 3 {
		t.Fatalf("expected 3 JSON links, got %v", decoded["links"])
	}

	secondLink := links[1].(map[string]any)
	if secondLink["openNewTab"] != false {
		t.Fatalf("expected second link openNewTab=false, got %v", secondLink["openNewTab"])
	}

	thirdLink := links[2].(map[string]any)
	if _, exists := thirdLink["openNewTab"]; exists {
		t.Fatalf("expected third link openNewTab to be omitted, got %v", thirdLink["openNewTab"])
	}
}

func TestAlertTableEmptySlicesAndOmittedDefaults(t *testing.T) {
	explicitEmptyBuilder, err := persespanel.New(
		"Ungrouped Read-Only Alerts",
		AlertTable(
			DefaultGroupBy(),
			AllowedActions(),
		),
	)
	if err != nil {
		t.Fatalf("unexpected error building AlertTable panel: %v", err)
	}

	raw, err := json.Marshal(explicitEmptyBuilder.Spec.Plugin.Spec)
	if err != nil {
		t.Fatalf("failed to marshal PluginSpec: %v", err)
	}

	var decoded map[string]any
	if err := json.Unmarshal(raw, &decoded); err != nil {
		t.Fatalf("failed to unmarshal PluginSpec JSON: %v", err)
	}

	defaultGroupBy, ok := decoded["defaultGroupBy"].([]any)
	if !ok || len(defaultGroupBy) != 0 {
		t.Fatalf("expected explicit empty defaultGroupBy [], got %#v", decoded["defaultGroupBy"])
	}

	allowedActions, ok := decoded["allowedActions"].([]any)
	if !ok || len(allowedActions) != 0 {
		t.Fatalf("expected explicit empty allowedActions [], got %#v", decoded["allowedActions"])
	}

	if _, exists := decoded["showLabels"]; exists {
		t.Fatalf("expected omitted showLabels when unset, got %v", decoded["showLabels"])
	}

	defaultBuilder, err := persespanel.New("Defaults", AlertTable())
	if err != nil {
		t.Fatalf("unexpected error building default AlertTable panel: %v", err)
	}

	defaultRaw, err := json.Marshal(defaultBuilder.Spec.Plugin.Spec)
	if err != nil {
		t.Fatalf("failed to marshal default PluginSpec: %v", err)
	}

	if string(defaultRaw) != "{}" {
		t.Fatalf("expected empty JSON object for default AlertTable, got %s", string(defaultRaw))
	}
}
