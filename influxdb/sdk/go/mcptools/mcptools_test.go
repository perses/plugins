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
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/perses/mcp-server/sdk/toolset"
	"github.com/perses/mcp-server/sdk/toolset/toolsettest"
	"github.com/perses/plugins/influxdb/sdk/go/mcptools"
)

// server is a fake InfluxDB: it records the InfluxQL or SQL queries and answers each one with response.
type server struct {
	response string
	queries  []string
}

func connect(t *testing.T, version string, db *server) *mcp.ClientSession {
	t.Helper()
	spec := map[string]any{"version": version, "proxy": map[string]any{"kind": "HTTPProxy", "spec": map[string]any{"url": "http://influx.invalid"}}}
	if version == "v1" {
		spec["database"] = "d"
	} else {
		spec["bucket"] = "d"
	}
	perses := &toolsettest.Perses{
		Datasources: []toolsettest.Datasource{{Name: "db", Kind: "InfluxDBDatasource", Default: true, PluginSpec: spec}},
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			query := r.URL.Query().Get("q")
			if r.Method == http.MethodPost {
				body, _ := io.ReadAll(r.Body)
				query = string(body)
			}
			db.queries = append(db.queries, query)
			_, _ = io.WriteString(w, db.response)
		}),
	}
	return toolsettest.Connect(t, mcptools.Toolset(), toolsettest.NewClient(t, perses))
}

func influxQL(series string) string {
	return `{"results":[{"series":[` + series + `]}]}`
}

func TestToolset(t *testing.T) {
	toolsettest.Check(t, mcptools.Toolset())
}

func TestDiscovery(t *testing.T) {
	for _, test := range []struct {
		tool, query, series, want string
		arguments                 map[string]any
	}{
		{
			tool: mcptools.ListMeasurementsToolName, query: "SHOW MEASUREMENTS", arguments: map[string]any{"search": "C", "limit": 1},
			// InfluxDB 3 adds a column before the ones of 1.x
			series: `{"name":"measurements","columns":["iox::measurement","name"],"values":[["measurements","cpu"],["measurements","disk_c"],["measurements","mem"]]}`,
			want:   `{"datasource":{"name":"db"},"measurements":["cpu"],"total":2,"returned":1,"truncated":true}`,
		},
		{
			tool: mcptools.ListFieldKeysToolName, query: `SHOW FIELD KEYS FROM "cpu"`, arguments: map[string]any{"measurement": "cpu"},
			series: `{"name":"cpu","columns":["fieldKey","fieldType"],"values":[["usage","float"],["n","integer"]]}`,
			want:   `{"datasource":{"name":"db"},"fields":[{"name":"usage","type":"float"},{"name":"n","type":"integer"}],"total":2,"returned":2,"truncated":false}`,
		},
		{
			tool: mcptools.ListTagKeysToolName, query: `SHOW TAG KEYS FROM "cpu"`, arguments: map[string]any{"measurement": "cpu"},
			series: `{"name":"cpu","columns":["tagKey"],"values":[["host"]],"partial":true}`,
			want:   `{"datasource":{"name":"db"},"tags":["host"],"total":1,"returned":1,"truncated":true}`,
		},
		{
			tool: mcptools.ListTagValuesToolName, query: `SHOW TAG VALUES FROM "cpu" WITH KEY = "host"`, arguments: map[string]any{"measurement": "cpu", "tag": "host"},
			series: `{"name":"cpu","columns":["key","value"],"values":[["host","b"],["host","a"]]}`,
			want:   `{"datasource":{"name":"db"},"values":["b","a"],"total":2,"returned":2,"truncated":false}`,
		},
	} {
		t.Run(test.tool, func(t *testing.T) {
			db := &server{response: influxQL(test.series)}
			res, got := toolsettest.CallTool(t, connect(t, "v1", db), test.tool, test.arguments)
			if res.IsError || got != test.want {
				t.Errorf("result = %s, want %s", got, test.want)
			}
			if len(db.queries) != 1 || db.queries[0] != test.query {
				t.Errorf("queries = %q, want %q", db.queries, test.query)
			}
		})
	}
}

func TestEscaping(t *testing.T) {
	db := &server{response: `{"results":[{}]}`}
	session := connect(t, "v1", db)
	res, got := toolsettest.CallTool(t, session, mcptools.ListTagValuesToolName,
		map[string]any{"measurement": `a"; DROP DATABASE x --`, "tag": `b\`})
	want := `{"datasource":{"name":"db"},"values":[],"total":0,"returned":0,"truncated":false}`
	if res.IsError || got != want {
		t.Errorf("result = %s, want %s", got, want)
	}
	if query := `SHOW TAG VALUES FROM "a\"; DROP DATABASE x --" WITH KEY = "b\\"`; len(db.queries) != 1 || db.queries[0] != query {
		t.Errorf("queries = %q, want %q", db.queries, query)
	}
	for _, measurement := range []string{"", "a\nb"} {
		if res, got = toolsettest.CallTool(t, session, mcptools.ListTagKeysToolName, map[string]any{"measurement": measurement}); !res.IsError || len(db.queries) != 1 {
			t.Errorf("%q = %s, queries = %q", measurement, got, db.queries)
		}
	}
}

func TestQuery(t *testing.T) {
	db := &server{response: influxQL(`{"name":"cpu","tags":{"host":"a"},"columns":["time","usage"],"values":[["t1",1],["t2",9007199254740993],["t3",3]]}`)}
	session := connect(t, "v1", db)
	res, got := toolsettest.CallTool(t, session, mcptools.QueryToolName, map[string]any{"query": "SELECT usage FROM cpu", "limit": 2})
	want := `{"datasource":{"name":"db"},"language":"influxql","series":[{"name":"cpu","tags":{"host":"a"},"columns":["time","usage"],"rows":[["t1",1],["t2",9007199254740993]],"total":3,"truncated":true}],"seriesCount":1,"truncated":true}`
	if res.IsError || got != want {
		t.Errorf("result = %s, want %s", got, want)
	}

	// Only the first 50 series are returned, and InfluxDB 1.x can cut a result off itself.
	db.response = influxQL(strings.Repeat(`{"name":"cpu","columns":["v"],"values":[[1]]},`, 50) + `{"name":"last","columns":["v"],"values":[[1]],"partial":true}`)
	res, got = toolsettest.CallTool(t, session, mcptools.QueryToolName, map[string]any{"query": "SELECT v FROM cpu"})
	if res.IsError || strings.Count(got, `"name":"cpu"`) != 50 || strings.Contains(got, "last") ||
		!strings.Contains(got, `"seriesCount":51,"truncated":true,"warnings":[`) {
		t.Errorf("many series = %.300s", got[max(0, len(got)-300):])
	}

	requests := len(db.queries)
	for _, arguments := range []map[string]any{{"query": " "}, {"query": "SELECT 1", "language": "flux"}} {
		if res, got = toolsettest.CallTool(t, session, mcptools.QueryToolName, arguments); !res.IsError || len(db.queries) != requests {
			t.Errorf("%v = %s", arguments, got)
		}
	}

	db.response = `{"results":[{"series":[{"name":"` + strings.Repeat("x", toolset.MaxBodyBytes) + `"}]}]}`
	res, got = toolsettest.CallTool(t, session, mcptools.QueryToolName, map[string]any{"query": "SELECT v FROM cpu"})
	if !res.IsError || !strings.Contains(got, "narrow the time range") {
		t.Errorf("large response = %.200s", got)
	}
}

func TestSQLQuery(t *testing.T) {
	db := &server{response: `[{"host":"a","v":1},{"host":"b","v":2}]`}
	session := connect(t, "v3", db)
	res, got := toolsettest.CallTool(t, session, mcptools.QueryToolName, map[string]any{"query": "SELECT * FROM cpu", "limit": 1})
	want := `{"datasource":{"name":"db"},"language":"sql","rows":[{"host":"a","v":1}],"total":2,"returned":1,"truncated":true}`
	if res.IsError || got != want {
		t.Errorf("result = %s, want %s", got, want)
	}
	if query := `{"db":"d","format":"json","q":"SELECT * FROM cpu"}`; len(db.queries) != 1 || db.queries[0] != query {
		t.Errorf("queries = %q", db.queries)
	}
	db.response = influxQL("")
	res, got = toolsettest.CallTool(t, session, mcptools.QueryToolName, map[string]any{"query": "SELECT v FROM cpu", "language": "influxql"})
	want = `{"datasource":{"name":"db"},"language":"influxql","series":[],"seriesCount":0,"truncated":false}`
	if res.IsError || got != want {
		t.Errorf("result = %s, want %s", got, want)
	}
}

func TestQueryDescription(t *testing.T) {
	for _, tool := range mcptools.Toolset().Tools {
		if tool.Definition.Name != mcptools.QueryToolName {
			continue
		}
		for _, filter := range []string{"now() - 1h", "now() - INTERVAL '1 hour'"} {
			if !strings.Contains(tool.Definition.Description, filter) {
				t.Errorf("the description lacks the time filter %q", filter)
			}
		}
	}
}
