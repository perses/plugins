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

package profile

import (
	"encoding/json"
	"testing"

	"github.com/perses/spec/go/plugin"

	querybuilder "github.com/perses/plugins/clickhouse/sdk/go/query/builder"
)

func TestClickHouseProfileQueryMarshalsItsOptions(t *testing.T) {
	option := ClickHouseProfileQuery("SELECT FunctionNames AS stack FROM otel_profiles", Datasource("clickhouse"))
	if option.Error != nil {
		t.Fatal(option.Error)
	}
	if option.Kind != plugin.KindProfileQuery {
		t.Fatalf("got kind %s, want %s", option.Kind, plugin.KindProfileQuery)
	}
	got, err := json.Marshal(option.Plugin)
	if err != nil {
		t.Fatal(err)
	}
	want := `{"kind":"ClickHouseProfileQuery","spec":{"datasource":{"kind":"ClickHouseDatasource","name":"clickhouse"},"query":"SELECT FunctionNames AS stack FROM otel_profiles"}}`
	if string(got) != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}

func TestClickHouseProfileQueryKeepsTheQueryBuilder(t *testing.T) {
	option := ClickHouseProfileQuery(
		"SELECT FunctionNames AS stack FROM otel_profiles",
		QueryBuilder(querybuilder.Spec{Table: "otel_profiles"}),
	)
	if option.Error != nil {
		t.Fatal(option.Error)
	}
	got, err := json.Marshal(option.Plugin)
	if err != nil {
		t.Fatal(err)
	}
	want := `{"kind":"ClickHouseProfileQuery","spec":{"query":"SELECT FunctionNames AS stack FROM otel_profiles","builder":{"table":"otel_profiles"}}}`
	if string(got) != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}
