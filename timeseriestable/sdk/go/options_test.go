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

package timeseriestable

import (
	"encoding/json"
	"testing"

	"github.com/perses/perses/go-sdk/common"
	"github.com/perses/perses/go-sdk/panel"
)

func marshalPlugin(t *testing.T, options ...Option) string {
	t.Helper()
	builder, err := panel.New("Time Series Table", Chart(options...))
	if err != nil {
		t.Fatalf("panel.New failed: %v", err)
	}
	jsonBytes, err := json.Marshal(builder.Spec.Plugin)
	if err != nil {
		t.Fatalf("failed to marshal the plugin: %v", err)
	}
	return string(jsonBytes)
}

func TestChart_WithoutOptions(t *testing.T) {
	got := marshalPlugin(t)
	want := `{"kind":"TimeSeriesTable","spec":{}}`
	if got != want {
		t.Errorf("unexpected plugin: got %s, want %s", got, want)
	}
}

func TestChart_WithFormat(t *testing.T) {
	unit := string(common.BinaryBytesUnit)
	got := marshalPlugin(t, Format(common.Format{Unit: &unit, DecimalPlaces: 2}))
	want := `{"kind":"TimeSeriesTable","spec":{"format":{"unit":"bytes","decimalPlaces":2}}}`
	if got != want {
		t.Errorf("unexpected plugin: got %s, want %s", got, want)
	}
}
