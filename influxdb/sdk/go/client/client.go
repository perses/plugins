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

package client

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"

	"github.com/perses/mcp-server/sdk/toolset"
	"github.com/perses/plugins/influxdb/sdk/go/datasource"
	"github.com/perses/plugins/influxdb/sdk/go/readonly"
)

var errNotJSON = errors.New("the server answered with a web page instead of JSON")

// Settings are the settings of an InfluxDB datasource that the tools apply.
type Settings struct {
	Version datasource.InfluxDBVersion
	// Database is the database of v1, or the bucket of v3.
	Database string
}

// Parse reads the plugin spec of an InfluxDB datasource and returns its *Settings. The datasource must have a proxy.
func Parse(ref toolset.Ref, pluginSpec json.RawMessage) (any, error) {
	var spec datasource.PluginSpec
	if err := json.Unmarshal(pluginSpec, &spec); err != nil {
		return nil, fmt.Errorf("invalid plugin spec of %s: %w", ref, err)
	}
	if spec.Proxy == nil {
		return nil, toolset.DirectURLError(ref)
	}
	database := spec.Database
	if spec.Version == datasource.VersionV3 {
		database = spec.Bucket
	}
	return &Settings{Version: spec.Version, Database: database}, nil
}

// Series is a series of an InfluxQL result.
type Series struct {
	Name    string            `json:"name"`
	Columns []string          `json:"columns"`
	Values  [][]any           `json:"values"`
	Tags    map[string]string `json:"tags"`
	// Partial is set by InfluxDB 1.x when it returned only the first rows, see its max-row-limit.
	Partial bool `json:"partial"`
}

// Client queries the InfluxDB API of a datasource. The numbers it returns are json.Number, so that they keep their
// digits.
type Client struct {
	datasource toolset.Datasource
	httpClient *http.Client
	settings   *Settings
}

// New returns a client of a resolved InfluxDB datasource.
func New(ds toolset.Datasource) (*Client, error) {
	settings, ok := ds.Settings().(*Settings)
	if !ok {
		return nil, fmt.Errorf("unexpected settings of %s", ds.Ref())
	}
	return &Client{datasource: ds, httpClient: ds.HTTPClient(), settings: settings}, nil
}

// Version is the version of the datasource.
func (c *Client) Version() datasource.InfluxDBVersion {
	return c.settings.Version
}

// InfluxQL runs a read-only InfluxQL query.
func (c *Client) InfluxQL(ctx context.Context, query string) ([]Series, error) {
	if err := readonly.AssertReadOnlyInfluxQL(query); err != nil {
		return nil, err
	}
	address := c.datasource.URL("query")
	address.RawQuery = url.Values{"db": {c.settings.Database}, "q": {query}}.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address.String(), nil)
	if err != nil {
		return nil, err
	}
	var response struct {
		Results []struct {
			Series []Series `json:"series"`
			Error  string   `json:"error"`
		} `json:"results"`
	}
	if err := c.read(req, &response); err != nil {
		return nil, err
	}
	var series []Series
	for _, result := range response.Results {
		if result.Error != "" {
			return nil, fmt.Errorf("error querying %s: %s", c.datasource.Ref(), toolset.ErrorMessage([]byte(result.Error)))
		}
		series = append(series, result.Series...)
	}
	return series, nil
}

// meansNoSQL reports whether the error of a SQL query suggests that the server has no SQL.
func meansNoSQL(err *toolset.HTTPError) bool {
	switch err.Status {
	case "404 Not Found":
		// InfluxDB 3 answers this for a database which it does not have.
		return !strings.Contains(err.Message, "database not found")
	case "403 Forbidden":
		// Perses refuses an endpoint which the datasource does not allow, as those for InfluxDB 2.x do.
		return strings.Contains(err.Message, `endpoint "/api/v3/query_sql"`)
	}
	return false
}

// SQL runs a SQL query with the API of InfluxDB 3, which refuses writes.
func (c *Client) SQL(ctx context.Context, query string) ([]map[string]any, error) {
	if c.settings.Version != datasource.VersionV3 {
		return nil, fmt.Errorf("SQL needs InfluxDB 3, and %s is %s: use the language influxql", c.datasource.Ref(), c.settings.Version)
	}
	body, err := json.Marshal(map[string]string{"db": c.settings.Database, "q": query, "format": "json"})
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.datasource.URL("api/v3/query_sql").String(), bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	var rows []map[string]any
	if err := c.read(req, &rows); err != nil {
		var httpErr *toolset.HTTPError
		// InfluxDB 2.x datasources have the version v3 too, and no SQL.
		if errors.Is(err, errNotJSON) || (errors.As(err, &httpErr) && meansNoSQL(httpErr)) {
			return nil, fmt.Errorf("%w (the server may be InfluxDB 2.x, which has no SQL: use the language influxql)", err)
		}
		return nil, err
	}
	return rows, nil
}

// read sends a request and decodes its JSON response into result.
func (c *Client) read(req *http.Request, result any) error {
	if err := c.do(req, result); err != nil {
		return fmt.Errorf("error querying %s: %w", c.datasource.Ref(), err)
	}
	return nil
}

func (c *Client) do(req *http.Request, result any) error {
	// #nosec G704 -- the client of the datasource only sends the requests to its Perses proxy.
	resp, err := c.httpClient.Do(req)
	if err != nil {
		var requestErr *url.Error
		if errors.As(err, &requestErr) {
			return requestErr.Err
		}
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode/100 != 2 {
		body, err := io.ReadAll(io.LimitReader(resp.Body, toolset.MaxBodyBytes))
		if err != nil {
			return err
		}
		return &toolset.HTTPError{Status: resp.Status, Message: toolset.ErrorMessage(body)}
	}
	// InfluxDB 2.x answers the paths it does not know with its web page.
	if strings.HasPrefix(resp.Header.Get("Content-Type"), "text/html") {
		return errNotJSON
	}
	decoder := json.NewDecoder(resp.Body)
	decoder.UseNumber()
	if err := decoder.Decode(result); err != nil {
		if errors.Is(err, toolset.ErrResponseTooLarge) {
			return err
		}
		return fmt.Errorf("invalid InfluxDB response: %w", err)
	}
	return nil
}
