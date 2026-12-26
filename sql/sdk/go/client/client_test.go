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

package client_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/perses/mcp-server/sdk/toolset"
	"github.com/perses/mcp-server/sdk/toolset/toolsettest"
	"github.com/perses/plugins/sql/sdk/go/client"
	datasourceSQL "github.com/perses/spec/go/datasource/proxy/sql"
)

var ref = toolset.Ref{Name: "db"}

func TestParse(t *testing.T) {
	settings, err := client.Parse(ref, json.RawMessage(`{"proxy":{"kind":"SQLProxy","spec":{"host":"h","database":"d","mariadb":{}}}}`))
	if err != nil {
		t.Fatal(err)
	}
	if got := settings.(*client.Settings).Driver; got != datasourceSQL.DriverMariaDB {
		t.Errorf("driver = %q", got)
	}
	if _, err = client.Parse(ref, json.RawMessage(`{}`)); !errors.Is(err, toolset.ErrNoProxy) {
		t.Errorf("without a proxy: %v", err)
	}
	_, err = client.Parse(ref, json.RawMessage(`{"proxy":{"kind":"HTTPProxy","spec":{"url":"http://a"}}}`))
	if err == nil || !strings.Contains(err.Error(), "SQLProxy") {
		t.Errorf("HTTP proxy: %v", err)
	}
}

// probe is a tool that keeps a client of the datasource it resolves.
func probe(result **client.Client) toolset.Tool {
	tool := &mcp.Tool{Name: "perses_probe_sql", Description: "probe", Annotations: toolset.ReadOnlyAnnotations(""),
		InputSchema: &jsonschema.Schema{Type: "object", AdditionalProperties: &jsonschema.Schema{Not: &jsonschema.Schema{}}}}
	return toolset.NewTool(tool, func(ctx context.Context, env toolset.Env, _ struct{}) (any, error) {
		ds, err := env.Datasource(ctx)
		if err != nil {
			return nil, err
		}
		*result = client.New(ds)
		return struct{}{}, nil
	})
}

// resolve returns the datasource "db" of a fake Perses whose proxy is served by handler.
func resolve(t *testing.T, handler http.HandlerFunc) *client.Client {
	t.Helper()
	perses := &toolsettest.Perses{
		Datasources: []toolsettest.Datasource{{Name: "db", Kind: "SQLDatasource", Default: true, PluginSpec: map[string]any{
			"proxy": map[string]any{"kind": "SQLProxy", "spec": map[string]any{"driver": "postgres", "host": "h", "database": "d"}},
		}}},
		Handler: handler,
	}
	var result *client.Client
	ts := &toolset.Toolset{Name: "sql", Kind: "SQLDatasource", DisplayName: "SQL", Parse: client.Parse, Tools: []toolset.Tool{probe(&result)}}
	session := toolsettest.Connect(t, ts, toolsettest.NewClient(t, perses))
	if res, text := toolsettest.CallTool(t, session, "perses_probe_sql", nil); res.IsError {
		t.Fatal(text)
	}
	return result
}

func TestQuery(t *testing.T) {
	c := resolve(t, func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if r.Method != http.MethodPost || r.URL.Path != "/proxy/globaldatasources/db" ||
			r.Header.Get("Content-Type") != "application/json" || string(body) != `{"query":"SELECT 1"}` {
			t.Errorf("request = %s %s %s %s", r.Method, r.URL.Path, r.Header.Get("Content-Type"), body)
		}
		_, _ = io.WriteString(w, `{"columns":[{"name":"id","type":"INT8"}],"rows":[{"id":9007199254740993}]}`)
	})
	got, err := c.Query(t.Context(), "SELECT 1")
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Columns) != 1 || got.Columns[0] != (client.Column{Name: "id", Type: "INT8"}) {
		t.Errorf("columns = %v", got.Columns)
	}
	if len(got.Rows) != 1 || got.Rows[0]["id"] != json.Number("9007199254740993") {
		t.Errorf("rows = %v", got.Rows)
	}
}

func TestQueryError(t *testing.T) {
	for status, want := range map[int]string{
		http.StatusBadRequest:          "only read-only queries",
		http.StatusInternalServerError: "the query or the connection to the database failed",
	} {
		c := resolve(t, func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(status)
			_, _ = io.WriteString(w, `{"message":"only read-only queries are allowed"}`)
		})
		_, err := c.Query(t.Context(), "SELECT 1")
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("status %d: %v", status, err)
		}
	}
}
