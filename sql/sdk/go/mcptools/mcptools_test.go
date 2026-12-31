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

package mcptools_test

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/perses/mcp-server/sdk/toolset"
	"github.com/perses/mcp-server/sdk/toolset/toolsettest"
	"github.com/perses/plugins/sql/sdk/go/mcptools"
)

// database is a fake SQL datasource: it records the queries and answers each one with response.
type database struct {
	response string
	queries  []string
}

func connect(t *testing.T, driver string, db *database) *mcp.ClientSession {
	t.Helper()
	perses := &toolsettest.Perses{
		Datasources: []toolsettest.Datasource{{Name: "db", Kind: "SQLDatasource", Default: true, PluginSpec: map[string]any{
			"proxy": map[string]any{"kind": "SQLProxy", "spec": map[string]any{"driver": driver, "host": "h", "database": "d"}},
		}}},
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var body struct{ Query string }
			data, _ := io.ReadAll(r.Body)
			if err := json.Unmarshal(data, &body); err != nil {
				t.Error(err)
			}
			db.queries = append(db.queries, body.Query)
			_, _ = io.WriteString(w, db.response)
		}),
	}
	return toolsettest.Connect(t, mcptools.Toolset(), toolsettest.NewClient(t, perses))
}

func TestToolset(t *testing.T) {
	toolsettest.Check(t, mcptools.Toolset())
}

func TestListTables(t *testing.T) {
	const columns = "SELECT table_schema AS schema_name, table_name AS table_name, table_type AS table_type FROM information_schema.tables WHERE "
	const order = " ORDER BY table_schema, table_name"
	for driver, scope := range map[string]string{
		"postgres": "table_schema NOT IN ('pg_catalog', 'information_schema') AND table_schema NOT IN ('timescaledb_information', 'timescaledb_experimental') AND table_schema NOT LIKE '\\_timescaledb\\_%'",
		"mysql":    "table_schema = DATABASE()",
		"mariadb":  "table_schema = DATABASE()",
	} {
		t.Run(driver, func(t *testing.T) {
			db := &database{response: `{"rows":[
				{"schema_name":"public","table_name":"Orders","table_type":"BASE TABLE"},
				{"schema_name":"public","table_name":"order_items","table_type":"VIEW"},
				{"schema_name":"public","table_name":"users","table_type":"BASE TABLE"}]}`}
			res, got := toolsettest.CallTool(t, connect(t, driver, db), mcptools.ListTablesToolName,
				map[string]any{"search": "ORDER", "limit": 1})
			want := `{"datasource":{"name":"db"},"tables":[{"schema":"public","name":"Orders","type":"BASE TABLE"}],"total":2,"returned":1,"truncated":true}`
			if res.IsError || got != want {
				t.Errorf("result = %s, want %s", got, want)
			}
			if len(db.queries) != 1 || db.queries[0] != columns+scope+order {
				t.Errorf("queries = %q", db.queries)
			}
		})
	}
}

func TestDescribeTable(t *testing.T) {
	db := &database{response: `{"rows":[{"schema_name":"public","table_name":"my-table é","column_name":"id","data_type":"bigint","is_nullable":"NO"},
		{"schema_name":"public","table_name":"my-table é","column_name":"at","data_type":"timestamp","is_nullable":"YES"}]}`}
	session := connect(t, "postgres", db)
	res, got := toolsettest.CallTool(t, session, mcptools.DescribeTableToolName, map[string]any{"table": "my-table é", "schema": "public"})
	want := `{"datasource":{"name":"db"},"columns":[{"schema":"public","table":"my-table é","name":"id","type":"bigint","nullable":false},{"schema":"public","table":"my-table é","name":"at","type":"timestamp","nullable":true}],"total":2,"returned":2,"truncated":false}`
	if res.IsError || got != want {
		t.Errorf("result = %s, want %s", got, want)
	}
	wantQuery := "SELECT table_schema AS schema_name, table_name AS table_name, column_name AS column_name, data_type AS data_type, is_nullable AS is_nullable " +
		"FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog', 'information_schema') AND table_schema NOT IN ('timescaledb_information', 'timescaledb_experimental') AND table_schema NOT LIKE '\\_timescaledb\\_%' AND table_name = 'my-table é' " +
		"AND table_schema = 'public' ORDER BY table_schema, table_name, ordinal_position"
	if len(db.queries) != 1 || db.queries[0] != wantQuery {
		t.Errorf("queries = %q", db.queries)
	}

	for _, arguments := range []map[string]any{
		{"table": "a\nb"}, {"table": ""}, {"table": "t", "schema": "a\x00b"},
	} {
		if res, got = toolsettest.CallTool(t, session, mcptools.DescribeTableToolName, arguments); !res.IsError {
			t.Errorf("%q = %s, want an error", arguments, got)
		}
	}
	if len(db.queries) != 1 {
		t.Errorf("invalid names reached the database: %q", db.queries[1:])
	}

	res, got = toolsettest.CallTool(t, session, mcptools.DescribeTableToolName, map[string]any{"table": "my-table é", "limit": 1})
	if res.IsError || !strings.Contains(got, `"total":2,"returned":1,"truncated":true`) {
		t.Errorf("limited columns = %s", got)
	}

	db.response = `{"rows":[]}`
	res, got = toolsettest.CallTool(t, session, mcptools.DescribeTableToolName, map[string]any{"table": "missing"})
	if !res.IsError || !strings.Contains(got, mcptools.ListTablesToolName) || !strings.Contains(got, "materialized view") {
		t.Errorf("missing table = %s", got)
	}
}

func TestQuery(t *testing.T) {
	db := &database{response: `{"columns":[{"name":"id","type":"INT8"},{"name":"note","type":"TEXT"}],
		"rows":[{"id":9007199254740993,"note":"a<b"},{"id":2,"note":null},{"id":3,"note":"c"}]}`}
	session := connect(t, "postgres", db)
	const query = "SELECT id, note FROM t WHERE note <> '--'"
	res, got := toolsettest.CallTool(t, session, mcptools.QueryToolName, map[string]any{"query": query, "limit": 2})
	want := `{"datasource":{"name":"db"},"columns":[{"name":"id","type":"INT8"},{"name":"note","type":"TEXT"}],"rows":[[9007199254740993,"a<b"],[2,null]],"total":3,"returned":2,"truncated":true}`
	if res.IsError || got != want {
		t.Errorf("result = %s, want %s", got, want)
	}
	if len(db.queries) != 1 || db.queries[0] != query {
		t.Errorf("queries = %q", db.queries)
	}
	if res, got = toolsettest.CallTool(t, session, mcptools.QueryToolName, map[string]any{"query": "  "}); !res.IsError || len(db.queries) != 1 {
		t.Errorf("blank query = %s, queries = %q", got, db.queries)
	}

	// The columns of the same name are returned once: repeating them would multiply the size of their value.
	db.response = `{"columns":[{"name":"id","type":"INT4"},{"name":"note","type":"TEXT"},{"name":"id","type":"INT8"},{"name":"id","type":"INT8"}],"rows":[{"id":2,"note":"a"}]}`
	res, got = toolsettest.CallTool(t, session, mcptools.QueryToolName, map[string]any{"query": "SELECT a.id, a.note, b.id, c.id FROM a, b, c"})
	want = `{"datasource":{"name":"db"},"columns":[{"name":"id","type":"INT8"},{"name":"note","type":"TEXT"}],"rows":[[2,"a"]],"total":1,"returned":1,"truncated":false,` +
		`"warnings":["several columns are named \"id\": only one of them is returned, give each an alias"]}`
	if res.IsError || got != want {
		t.Errorf("duplicate columns = %s, want %s", got, want)
	}

	db.response = `{"rows":[{"a":"` + strings.Repeat("x", toolset.MaxBodyBytes) + `"}]}`
	res, got = toolsettest.CallTool(t, session, mcptools.QueryToolName, map[string]any{"query": "SELECT a FROM t"})
	if !res.IsError || !strings.Contains(got, "LIMIT") {
		t.Errorf("large response = %.200s", got)
	}
}

// MySQL and MariaDB have no materialized views.
func TestDescribeMissingTableWithoutMaterializedViews(t *testing.T) {
	for _, driver := range []string{"mysql", "mariadb"} {
		session := connect(t, driver, &database{response: `{"rows":[]}`})
		res, got := toolsettest.CallTool(t, session, mcptools.DescribeTableToolName, map[string]any{"table": "missing"})
		if !res.IsError || !strings.Contains(got, mcptools.ListTablesToolName) || strings.Contains(got, "materialized") {
			t.Errorf("%s: missing table = %s", driver, got)
		}
	}
}

// The names with a quote or a backslash are encoded as each database reads them, whatever its settings.
func TestDescribeTableWithSpecialNames(t *testing.T) {
	for driver, literals := range map[string][2]string{
		"postgres": {`E'O''Brien'`, `E'a\\''--b'`},
		"mysql":    {`_utf8mb4 X'4f27427269656e'`, `_utf8mb4 X'615c272d2d62'`},
		"mariadb":  {`_utf8mb4 X'4f27427269656e'`, `_utf8mb4 X'615c272d2d62'`},
	} {
		db := &database{response: `{"rows":[{"schema_name":"s","table_name":"t","column_name":"id","data_type":"int","is_nullable":"NO"}]}`}
		res, got := toolsettest.CallTool(t, connect(t, driver, db), mcptools.DescribeTableToolName,
			map[string]any{"table": "O'Brien", "schema": `a\'--b`})
		if res.IsError || len(db.queries) != 1 {
			t.Fatalf("%s: result = %s, queries = %q", driver, got, db.queries)
		}
		for _, want := range []string{"table_name = " + literals[0] + " AND", "table_schema = " + literals[1] + " ORDER BY"} {
			if !strings.Contains(db.queries[0], want) {
				t.Errorf("%s: query = %s, want %s", driver, db.queries[0], want)
			}
		}
	}
}
