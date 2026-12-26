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
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCreate(t *testing.T) {
	builder, err := create("SELECT 1", Datasource("influx"), QueryLanguage(SQL), SeriesNameFormat("{{host}}"))
	require.NoError(t, err)
	assert.Equal(t, SQL, builder.QueryLanguage)
	assert.Equal(t, "{{host}}", builder.SeriesNameFormat)

	builder, err = create("SELECT 1", Datasource("$ds"), TimeColumn("at"), ValueColumns("a"), LabelColumns("b"), MinStep(60))
	require.NoError(t, err)
	selector, err := json.Marshal(builder.Datasource)
	require.NoError(t, err)
	assert.JSONEq(t, `"$ds"`, string(selector))
	assert.Equal(t, []string{"a"}, builder.ValueColumns)
	assert.Equal(t, []string{"b"}, builder.LabelColumns)
	assert.Equal(t, "at", builder.TimeColumn)
	assert.Equal(t, 60, builder.MinStep)
	_, err = create("SELECT 1", MinStep(0))
	assert.Error(t, err)

	_, err = create("")
	assert.Error(t, err)
	_, err = create("SELECT 1", QueryLanguage("promql"))
	assert.Error(t, err)
}
