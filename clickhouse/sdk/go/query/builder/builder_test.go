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

package builder

import (
	"encoding/json"
	"testing"
)

func TestSpecMarshalsAsTheBuilderOfTheQueryEditor(t *testing.T) {
	spec := Spec{
		Table:      "otel_traces",
		TimeColumn: "Timestamp",
		Filters:    []Filter{{Column: "ServiceName", Operator: OperatorEqual, Value: "$service"}},
		Format:     FormatTable,
		Aggregations: []Aggregation{
			{Function: FunctionCount},
			{Function: FunctionP95, Column: "Duration / 1e6", Alias: "p95_ms"},
		},
		GroupBy: []string{"ServiceName"},
		Limit:   10,
	}
	got, err := json.Marshal(spec)
	if err != nil {
		t.Fatal(err)
	}
	want := `{"table":"otel_traces","timeColumn":"Timestamp","filters":[{"column":"ServiceName","operator":"=","value":"$service"}],"format":"table","aggregations":[{"function":"count"},{"function":"p95","column":"Duration / 1e6","alias":"p95_ms"}],"groupBy":["ServiceName"],"limit":10}`
	if string(got) != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}

func TestSpecOmitsUnsetSettings(t *testing.T) {
	got, err := json.Marshal(Spec{Table: "otel_logs"})
	if err != nil {
		t.Fatal(err)
	}
	if want := `{"table":"otel_logs"}`; string(got) != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}
