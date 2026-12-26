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

package timeseries_test

import (
	"encoding/json"
	"testing"

	timeseries "github.com/perses/plugins/sql/sdk/go/query/time-series"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSQLTimeSeriesQuery(t *testing.T) {
	t.Run("query only", func(t *testing.T) {
		option := timeseries.SQLTimeSeriesQuery("SELECT 1")
		require.NoError(t, option.Error)
		data, err := json.Marshal(option.Plugin)
		require.NoError(t, err)
		assert.JSONEq(t, `{"kind":"SQLTimeSeriesQuery","spec":{"query":"SELECT 1"}}`, string(data))
	})

	t.Run("all options", func(t *testing.T) {
		option := timeseries.SQLTimeSeriesQuery("SELECT ts, host, cpu FROM m",
			timeseries.Datasource("db"),
			timeseries.MinStep(60),
			timeseries.TimeColumn("ts"),
			timeseries.LabelColumns("host"),
			timeseries.ValueColumns("cpu"),
			timeseries.TimeFormat(timeseries.TimeFormatUnix),
		)
		require.NoError(t, option.Error)
		data, err := json.Marshal(option.Plugin)
		require.NoError(t, err)
		assert.JSONEq(t, `{"kind":"SQLTimeSeriesQuery","spec":{"datasource":{"kind":"SQLDatasource","name":"db"},"query":"SELECT ts, host, cpu FROM m","minStep":60,"timeColumn":"ts","labelColumns":["host"],"valueColumns":["cpu"],"timeFormat":"unix"}}`, string(data))
	})

	t.Run("datasource given as a variable", func(t *testing.T) {
		option := timeseries.SQLTimeSeriesQuery("SELECT 1", timeseries.Datasource("$ds"))
		require.NoError(t, option.Error)
		data, err := json.Marshal(option.Plugin)
		require.NoError(t, err)
		assert.JSONEq(t, `{"kind":"SQLTimeSeriesQuery","spec":{"datasource":"$ds","query":"SELECT 1"}}`, string(data))
	})

	t.Run("invalid options are rejected", func(t *testing.T) {
		assert.Error(t, timeseries.SQLTimeSeriesQuery("").Error)
		assert.Error(t, timeseries.SQLTimeSeriesQuery("SELECT 1", timeseries.MinStep(-1)).Error)
		assert.Error(t, timeseries.SQLTimeSeriesQuery("SELECT 1", timeseries.TimeFormat("nope")).Error)
	})
}
