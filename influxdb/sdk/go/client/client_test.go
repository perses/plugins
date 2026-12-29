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
	"github.com/perses/plugins/influxdb/sdk/go/client"
	"github.com/perses/plugins/influxdb/sdk/go/datasource"
)

var ref = toolset.Ref{Name: "db"}

const (
	proxy  = `"proxy":{"kind":"HTTPProxy","spec":{"url":"http://influx.invalid"}}`
	prefix = "/proxy/globaldatasources/db/"
)

func TestParse(t *testing.T) {
	for spec, want := range map[string]client.Settings{
		`{"version":"v1","database":"d",` + proxy + `}`: {Version: datasource.VersionV1, Database: "d"},
		`{"version":"v3","bucket":"b",` + proxy + `}`:   {Version: datasource.VersionV3, Database: "b"},
	} {
		settings, err := client.Parse(ref, json.RawMessage(spec))
		if err != nil {
			t.Fatal(err)
		}
		if got := *settings.(*client.Settings); got != want {
			t.Errorf("settings = %+v, want %+v", got, want)
		}
	}
	_, err := client.Parse(ref, json.RawMessage(`{"version":"v1","database":"d","directUrl":"http://a"}`))
	if !errors.Is(err, toolset.ErrNoProxy) {
		t.Errorf("directUrl: %v", err)
	}
}

// resolve returns a client of the datasource "db" of a fake Perses whose proxy is served by handler.
func resolve(t *testing.T, version string, handler http.HandlerFunc) *client.Client {
	t.Helper()
	spec := map[string]any{"version": version, "proxy": map[string]any{"kind": "HTTPProxy", "spec": map[string]any{"url": "http://influx.invalid"}}}
	if version == "v1" {
		spec["database"] = "d"
	} else {
		spec["bucket"] = "d"
	}
	perses := &toolsettest.Perses{
		Datasources: []toolsettest.Datasource{{Name: "db", Kind: "InfluxDBDatasource", Default: true, PluginSpec: spec}},
		Handler:     handler,
	}
	var result *client.Client
	tool := &mcp.Tool{Name: "perses_probe_influxdb", Description: "probe", Annotations: toolset.ReadOnlyAnnotations(""),
		InputSchema: &jsonschema.Schema{Type: "object", AdditionalProperties: &jsonschema.Schema{Not: &jsonschema.Schema{}}}}
	ts := &toolset.Toolset{Name: "influxdb", Kind: "InfluxDBDatasource", DisplayName: "InfluxDB", Parse: client.Parse,
		Tools: []toolset.Tool{toolset.NewTool(tool, func(ctx context.Context, env toolset.Env, _ struct{}) (any, error) {
			ds, err := env.Datasource(ctx)
			if err != nil {
				return nil, err
			}
			result, err = client.New(ds)
			return struct{}{}, err
		})}}
	session := toolsettest.Connect(t, ts, toolsettest.NewClient(t, perses))
	if res, text := toolsettest.CallTool(t, session, tool.Name, nil); res.IsError {
		t.Fatal(text)
	}
	return result
}

func TestInfluxQL(t *testing.T) {
	requests := 0
	response := `{"results":[{"series":[{"name":"cpu","tags":{"h":"a"},"columns":["time","v"],"values":[["2026-01-01T00:00:00Z",9007199254740993]],"partial":true}]}]}`
	c := resolve(t, "v1", func(w http.ResponseWriter, r *http.Request) {
		requests++
		params := r.URL.Query()
		if r.Method != http.MethodGet || r.URL.Path != prefix+"query" || params.Get("db") != "d" ||
			params.Get("q") != "SELECT v FROM cpu" || params.Has("epoch") {
			t.Errorf("request = %s %s", r.Method, r.URL)
		}
		_, _ = io.WriteString(w, response)
	})
	series, err := c.InfluxQL(t.Context(), "SELECT v FROM cpu")
	if err != nil {
		t.Fatal(err)
	}
	if len(series) != 1 || series[0].Name != "cpu" || series[0].Tags["h"] != "a" || !series[0].Partial ||
		series[0].Values[0][1] != json.Number("9007199254740993") {
		t.Errorf("series = %+v", series)
	}
	if _, err = c.InfluxQL(t.Context(), "DROP DATABASE x"); err == nil || requests != 1 {
		t.Errorf("write: %v, %d requests", err, requests)
	}
	response = `{"results":[{"error":"database not found: d"}]}`
	if _, err = c.InfluxQL(t.Context(), "SELECT v FROM cpu"); err == nil || !strings.Contains(err.Error(), "database not found") {
		t.Errorf("result error: %v", err)
	}
}

func TestSQL(t *testing.T) {
	status := http.StatusOK
	c := resolve(t, "v3", func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if r.Method != http.MethodPost || r.URL.Path != prefix+"api/v3/query_sql" || string(body) != `{"db":"d","format":"json","q":"SELECT 1"}` {
			t.Errorf("request = %s %s %s", r.Method, r.URL.Path, body)
		}
		w.WriteHeader(status)
		_, _ = io.WriteString(w, `[{"v":9007199254740993}]`)
	})
	rows, err := c.SQL(t.Context(), "SELECT 1")
	if err != nil || len(rows) != 1 || rows[0]["v"] != json.Number("9007199254740993") {
		t.Errorf("rows = %v, %v", rows, err)
	}
	status = http.StatusNotFound
	if _, err = c.SQL(t.Context(), "SELECT 1"); err == nil || !strings.Contains(err.Error(), "influxql") {
		t.Errorf("404: %v", err)
	}
	// InfluxDB 2.x answers an unknown path with its web page.
	web := resolve(t, "v3", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, "<!doctype html><html></html>")
	})
	if _, err = web.SQL(t.Context(), "SELECT 1"); err == nil || !strings.Contains(err.Error(), "influxql") {
		t.Errorf("web page: %v", err)
	}
	// InfluxDB 3 answers 404 for an unknown database: that is not a server without SQL.
	missing := resolve(t, "v3", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = io.WriteString(w, `{"error":"query error: database not found: d"}`)
	})
	if _, err = missing.SQL(t.Context(), "SELECT 1"); err == nil || !strings.Contains(err.Error(), "database not found") ||
		strings.Contains(err.Error(), "influxql") {
		t.Errorf("unknown database: %v", err)
	}
	// A datasource of InfluxDB 2.x does not allow the SQL endpoint, so Perses answers before the server.
	forbidden := func(message string) *client.Client {
		return resolve(t, "v3", func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusForbidden)
			_, _ = io.WriteString(w, message)
		})
	}
	endpoint := `{"message":"forbidden access: you are not allowed to use this endpoint \"/api/v3/query_sql\" with the HTTP method POST"}`
	if _, err = forbidden(endpoint).SQL(t.Context(), "SELECT 1"); err == nil || !strings.Contains(err.Error(), "use the language influxql") {
		t.Errorf("forbidden endpoint: %v", err)
	}
	if _, err = forbidden(`{"message":"the token cannot read this database"}`).SQL(t.Context(), "SELECT 1"); err == nil ||
		strings.Contains(err.Error(), "influxql") {
		t.Errorf("missing permission: %v", err)
	}
	v1 := resolve(t, "v1", func(http.ResponseWriter, *http.Request) { t.Error("unexpected request") })
	if _, err = v1.SQL(t.Context(), "SELECT 1"); err == nil || !strings.Contains(err.Error(), "influxql") {
		t.Errorf("v1: %v", err)
	}
}
