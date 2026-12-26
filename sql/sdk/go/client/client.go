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

// Package client queries a SQL datasource through the SQL proxy of Perses.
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
	datasourceSQL "github.com/perses/spec/go/datasource/proxy/sql"
)

// Settings are the settings of a SQL datasource that the tools apply.
type Settings struct {
	Driver datasourceSQL.Driver
}

// Parse reads the plugin spec of a SQL datasource and returns its *Settings. The datasource must have a SQL proxy.
func Parse(ref toolset.Ref, pluginSpec json.RawMessage) (any, error) {
	var plugin struct {
		Proxy *struct {
			Kind string          `json:"kind"`
			Spec json.RawMessage `json:"spec"`
		} `json:"proxy"`
	}
	if err := json.Unmarshal(pluginSpec, &plugin); err != nil {
		return nil, fmt.Errorf("invalid plugin spec of %s: %w", ref, err)
	}
	if plugin.Proxy == nil {
		return nil, fmt.Errorf("%s has no proxy: %w", ref, toolset.ErrNoProxy)
	}
	if plugin.Proxy.Kind != datasourceSQL.ProxyKindName {
		return nil, fmt.Errorf("%s needs a %s, not a %q proxy", ref, datasourceSQL.ProxyKindName, plugin.Proxy.Kind)
	}
	var config datasourceSQL.Config
	if err := json.Unmarshal(plugin.Proxy.Spec, &config); err != nil {
		return nil, fmt.Errorf("invalid SQL proxy of %s: %w", ref, err)
	}
	return &Settings{Driver: config.Driver}, nil
}

// Column is a column of a query result.
type Column struct {
	Name string `json:"name"`
	Type string `json:"type"`
}

// Response is the result of a query. The numbers of the rows are json.Number, so that they keep their digits.
type Response struct {
	Columns []Column         `json:"columns"`
	Rows    []map[string]any `json:"rows"`
}

// Client queries a SQL datasource.
type Client struct {
	datasource toolset.Datasource
	httpClient *http.Client
}

// New returns a client of a resolved SQL datasource.
func New(ds toolset.Datasource) *Client {
	return &Client{datasource: ds, httpClient: ds.HTTPClient()}
}

// Query runs a query. The Perses SQL proxy only accepts queries which read, and runs them in a read-only transaction.
func (c *Client) Query(ctx context.Context, query string) (*Response, error) {
	result, err := c.query(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("error querying %s: %w", c.datasource.Ref(), err)
	}
	return result, nil
}

// address is the proxy URL of the datasource, without the trailing slash that URL("") adds.
func (c *Client) address() string {
	u := c.datasource.URL("")
	u.Path, u.RawPath = strings.TrimSuffix(u.Path, "/"), strings.TrimSuffix(u.RawPath, "/")
	return u.String()
}

func (c *Client) query(ctx context.Context, query string) (*Response, error) {
	body, err := json.Marshal(map[string]string{"query": query})
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.address(), bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	// #nosec G704 -- the client of the datasource only sends the requests to its Perses proxy.
	resp, err := c.httpClient.Do(req)
	if err != nil {
		var requestErr *url.Error
		if errors.As(err, &requestErr) {
			return nil, requestErr.Err
		}
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode/100 != 2 {
		message, err := io.ReadAll(io.LimitReader(resp.Body, toolset.MaxBodyBytes))
		if err != nil {
			return nil, err
		}
		httpErr := &toolset.HTTPError{Status: resp.Status, Message: toolset.ErrorMessage(message)}
		if resp.StatusCode == http.StatusInternalServerError {
			return nil, fmt.Errorf("%w (the SQL proxy does not report why a query failed: check the tables and columns it names; the details are in the logs of the Perses server)", httpErr)
		}
		return nil, httpErr
	}
	var result Response
	decoder := json.NewDecoder(resp.Body)
	decoder.UseNumber()
	if err := decoder.Decode(&result); err != nil {
		if errors.Is(err, toolset.ErrResponseTooLarge) {
			return nil, err
		}
		return nil, fmt.Errorf("invalid SQL response: %w", err)
	}
	return &result, nil
}
