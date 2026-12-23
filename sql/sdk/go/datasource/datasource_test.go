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

package datasource_test

import (
	"encoding/json"
	"testing"

	"github.com/perses/perses/go-sdk/dashboard"
	sqlDatasource "github.com/perses/plugins/sql/sdk/go/datasource"
	datasourceSQL "github.com/perses/spec/go/datasource/proxy/sql"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func pluginJSON(t *testing.T, options ...sqlDatasource.Option) string {
	t.Helper()
	builder, err := dashboard.New("test", dashboard.ProjectName("test"), dashboard.AddDatasource("db", sqlDatasource.SQL(options...)))
	require.NoError(t, err)
	data, err := json.Marshal(builder.Dashboard.Spec.Datasources["db"].Plugin)
	require.NoError(t, err)
	return string(data)
}

func TestSQL(t *testing.T) {
	t.Run("postgres", func(t *testing.T) {
		actual := pluginJSON(t,
			sqlDatasource.Postgres("localhost:5432", "metrics", &datasourceSQL.PostgresConfig{SSLMode: datasourceSQL.SSLModeRequire, MaxConns: 5}),
			sqlDatasource.Secret("db-secret"),
		)
		assert.JSONEq(t, `{"kind":"SQLDatasource","spec":{"proxy":{"kind":"SQLProxy","spec":{"driver":"postgres","host":"localhost:5432","database":"metrics","secret":"db-secret","postgres":{"sslMode":"require","maxConns":5}}}}}`, actual)
	})

	t.Run("mysql", func(t *testing.T) {
		actual := pluginJSON(t, sqlDatasource.MySQL("localhost:3306", "metrics", &datasourceSQL.MySQLConfig{Timeout: "5s"}))
		assert.JSONEq(t, `{"kind":"SQLDatasource","spec":{"proxy":{"kind":"SQLProxy","spec":{"driver":"mysql","host":"localhost:3306","database":"metrics","mysql":{"timeout":"5s"}}}}}`, actual)
	})

	t.Run("mariadb without driver options", func(t *testing.T) {
		actual := pluginJSON(t, sqlDatasource.MariaDB("localhost:3307", "metrics", nil))
		assert.JSONEq(t, `{"kind":"SQLDatasource","spec":{"proxy":{"kind":"SQLProxy","spec":{"driver":"mariadb","host":"localhost:3307","database":"metrics"}}}}`, actual)
	})

	t.Run("invalid config is rejected", func(t *testing.T) {
		for name, options := range map[string][]sqlDatasource.Option{
			"no database option": nil,
			"empty host":         {sqlDatasource.Postgres("", "metrics", nil)},
			"empty database":     {sqlDatasource.MySQL("localhost:3306", "", nil)},
			"unknown ssl mode":   {sqlDatasource.Postgres("localhost:5432", "metrics", &datasourceSQL.PostgresConfig{SSLMode: "nope"})},
		} {
			_, err := dashboard.New("test", dashboard.ProjectName("test"), dashboard.AddDatasource("db", sqlDatasource.SQL(options...)))
			assert.Error(t, err, name)
		}
	})
}

func TestSelector(t *testing.T) {
	selector, err := sqlDatasource.Selector("db")
	require.NoError(t, err)
	require.NotNil(t, selector.Static)
	assert.Equal(t, "SQLDatasource", selector.Static.Kind)
	assert.Equal(t, "db", selector.Static.Name)
}
