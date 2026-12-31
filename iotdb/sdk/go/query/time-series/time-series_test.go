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

package timeseries

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestIoTDBTimeSeriesQueryMarshalsOptions(t *testing.T) {
	builder, err := create(
		"SELECT time, device, temperature FROM sensor",
		Database("factory"),
		LabelColumns("device", "line"),
	)
	if err != nil {
		t.Fatal(err)
	}
	data, err := json.Marshal(builder)
	if err != nil {
		t.Fatal(err)
	}
	var got struct {
		Query        string   `json:"query"`
		Database     string   `json:"database"`
		LabelColumns []string `json:"labelColumns"`
	}
	if err := json.Unmarshal(data, &got); err != nil {
		t.Fatal(err)
	}
	want := struct {
		Query        string   `json:"query"`
		Database     string   `json:"database"`
		LabelColumns []string `json:"labelColumns"`
	}{
		Query:        "SELECT time, device, temperature FROM sensor",
		Database:     "factory",
		LabelColumns: []string{"device", "line"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %#v, want %#v", got, want)
	}
}
