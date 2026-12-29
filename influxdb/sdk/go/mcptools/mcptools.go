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

// Package mcptools provides the MCP tools of the InfluxDB datasources: discovery of the measurements, fields and tags, and read-only queries.
package mcptools

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/perses/mcp-server/sdk/toolset"
	"github.com/perses/plugins/influxdb/sdk/go/client"
	"github.com/perses/plugins/influxdb/sdk/go/datasource"
)

// Name is the name of the toolset: the resource that enables its tools.
const Name = "influxdb"

const (
	ListMeasurementsToolName = "perses_list_influxdb_measurements"
	ListFieldKeysToolName    = "perses_list_influxdb_field_keys"
	ListTagKeysToolName      = "perses_list_influxdb_tag_keys"
	ListTagValuesToolName    = "perses_list_influxdb_tag_values"

	defaultListLimit = 100
	maxListLimit     = 500

	QueryToolName    = "perses_query_influxdb"
	defaultRowsLimit = 100
	maxRowsLimit     = 1000
	maxSeries        = 50

	languageInfluxQL = "influxql"
	languageSQL      = "sql"
)

// Toolset returns the toolset of the InfluxDB datasources.
func Toolset() *toolset.Toolset {
	return &toolset.Toolset{
		Name:        Name,
		Kind:        datasource.PluginKind,
		DisplayName: "InfluxDB",
		Parse:       client.Parse,
		Tools: []toolset.Tool{
			toolset.NewTool(readOnlyTool(ListMeasurementsToolName, "List the measurements of an InfluxDB datasource.",
				listProperties(), nil), listMeasurements),
			toolset.NewTool(readOnlyTool(ListFieldKeysToolName, "List the fields of an InfluxDB measurement, with their types.",
				listProperties("measurement"), []string{"measurement"}), listFieldKeys),
			toolset.NewTool(readOnlyTool(ListTagKeysToolName, "List the tag keys of an InfluxDB measurement.",
				listProperties("measurement"), []string{"measurement"}), listTagKeys),
			toolset.NewTool(readOnlyTool(ListTagValuesToolName, "List the values of a tag of an InfluxDB measurement.",
				listProperties("measurement", "tag"), []string{"measurement", "tag"}), listTagValues),
			toolset.NewTool(readOnlyTool(QueryToolName, "Run a read-only query on an InfluxDB datasource. Put the time filter in the query: WHERE time > now() - 1h in InfluxQL, WHERE time > now() - INTERVAL '1 hour' in SQL. "+
				"Dashboard macros such as $__timeFilter and dashboard variables are not available. InfluxQL must be a single SELECT, SHOW or EXPLAIN statement. SQL needs InfluxDB 3.",
				map[string]*jsonschema.Schema{
					"query":    stringSchema("The query."),
					"language": {Type: "string", Enum: []any{languageInfluxQL, languageSQL}, Description: "Defaults to influxql for a v1 datasource and sql for a v3 one."},
					"limit":    limitSchema(defaultRowsLimit, maxRowsLimit),
				}, []string{"query"}), runQuery),
		},
	}
}

func readOnlyTool(name, description string, properties map[string]*jsonschema.Schema, required []string) *mcp.Tool {
	return &mcp.Tool{
		Name:        name,
		Description: description,
		Annotations: toolset.ReadOnlyAnnotations(""),
		InputSchema: &jsonschema.Schema{
			Type:                 "object",
			Properties:           properties,
			Required:             required,
			AdditionalProperties: &jsonschema.Schema{Not: &jsonschema.Schema{}},
		},
	}
}

func stringSchema(description string) *jsonschema.Schema {
	return &jsonschema.Schema{Type: "string", Description: description}
}

func limitSchema(defaultLimit, maxLimit int) *jsonschema.Schema {
	return &jsonschema.Schema{
		Type: "integer", Minimum: new(1.0), Maximum: new(float64(maxLimit)),
		Description: fmt.Sprintf("Maximum number of results (default %d, max %d).", defaultLimit, maxLimit),
	}
}

// listProperties returns the arguments of a list tool: the given names, search and limit.
func listProperties(names ...string) map[string]*jsonschema.Schema {
	properties := map[string]*jsonschema.Schema{
		"search": stringSchema("Case-insensitive substring filter."),
		"limit":  limitSchema(defaultListLimit, maxListLimit),
	}
	for _, name := range names {
		properties[name] = stringSchema(fmt.Sprintf("Name of the %s.", name))
	}
	return properties
}

type listInput struct {
	Search string `json:"search,omitempty"`
	Limit  int    `json:"limit,omitempty"`
}

type measurementInput struct {
	listInput
	Measurement string `json:"measurement"`
}

type tagInput struct {
	measurementInput
	Tag string `json:"tag"`
}

type page struct {
	Total     int  `json:"total"`
	Returned  int  `json:"returned"`
	Truncated bool `json:"truncated"`
}

// truncate returns the first items up to the limit of a call, and the page describing them.
func truncate[T any](items []T, limit, defaultLimit, maxLimit int) ([]T, page) {
	if limit <= 0 {
		limit = defaultLimit
	}
	returned := min(limit, maxLimit, len(items))
	return items[:returned], page{Total: len(items), Returned: returned, Truncated: returned < len(items)}
}

type measurementsOutput struct {
	Datasource   toolset.Ref `json:"datasource"`
	Measurements []string    `json:"measurements"`
	page
}

type field struct {
	Name string `json:"name"`
	Type string `json:"type"`
}

type fieldsOutput struct {
	Datasource toolset.Ref `json:"datasource"`
	Fields     []field     `json:"fields"`
	page
}

type tagsOutput struct {
	Datasource toolset.Ref `json:"datasource"`
	Tags       []string    `json:"tags"`
	page
}

type valuesOutput struct {
	Datasource toolset.Ref `json:"datasource"`
	Values     []string    `json:"values"`
	page
}

// quote returns name as an InfluxQL identifier.
func quote(name string) (string, error) {
	if name == "" || strings.ContainsFunc(name, unicode.IsControl) {
		return "", errors.New("measurement and tag names can't be empty nor contain control characters")
	}
	return `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(name) + `"`, nil
}

func resolve(ctx context.Context, env toolset.Env) (toolset.Ref, *client.Client, error) {
	ds, err := env.Datasource(ctx)
	if err != nil {
		return toolset.Ref{}, nil, err
	}
	c, err := client.New(ds)
	return ds.Ref(), c, err
}

// names returns the items of the SHOW statement that match search, built by item from the columns of a row. partial is
// set when InfluxDB did not return all of them.
func names[T any](ctx context.Context, env toolset.Env, statement, search string, item func(column func(string) string) (T, string)) (ref toolset.Ref, items []T, partial bool, err error) {
	ref, c, err := resolve(ctx, env)
	if err != nil {
		return ref, nil, false, err
	}
	series, err := c.InfluxQL(ctx, statement)
	if errors.Is(err, toolset.ErrResponseTooLarge) {
		err = fmt.Errorf("%w: query with a narrower SHOW statement instead", err)
	}
	if err != nil {
		return ref, nil, false, err
	}
	search = strings.ToLower(search)
	items = []T{}
	for _, s := range series {
		partial = partial || s.Partial
		for _, row := range s.Values {
			// The columns are found by name: InfluxDB 3 adds one before those of 1.x.
			value, name := item(func(column string) string {
				i := slices.Index(s.Columns, column)
				if i < 0 || i >= len(row) {
					return ""
				}
				text, _ := row[i].(string)
				return text
			})
			if strings.Contains(strings.ToLower(name), search) {
				items = append(items, value)
			}
		}
	}
	return ref, items, partial, nil
}

// column returns the item of the rows of a statement whose names are in one column.
func column(name string) func(func(string) string) (string, string) {
	return func(get func(string) string) (string, string) {
		value := get(name)
		return value, value
	}
}

// paged applies the limit of a call to the items of a SHOW statement.
func paged[T any](items []T, limit int, partial bool) ([]T, page) {
	items, resultPage := truncate(items, limit, defaultListLimit, maxListLimit)
	resultPage.Truncated = resultPage.Truncated || partial
	return items, resultPage
}

func listMeasurements(ctx context.Context, env toolset.Env, input listInput) (any, error) {
	ref, items, partial, err := names(ctx, env, "SHOW MEASUREMENTS", input.Search, column("name"))
	if err != nil {
		return nil, err
	}
	items, resultPage := paged(items, input.Limit, partial)
	return &measurementsOutput{Datasource: ref, Measurements: items, page: resultPage}, nil
}

func listFieldKeys(ctx context.Context, env toolset.Env, input measurementInput) (any, error) {
	measurement, err := quote(input.Measurement)
	if err != nil {
		return nil, err
	}
	ref, items, partial, err := names(ctx, env, "SHOW FIELD KEYS FROM "+measurement, input.Search,
		func(get func(string) string) (field, string) {
			return field{Name: get("fieldKey"), Type: get("fieldType")}, get("fieldKey")
		})
	if err != nil {
		return nil, err
	}
	items, resultPage := paged(items, input.Limit, partial)
	return &fieldsOutput{Datasource: ref, Fields: items, page: resultPage}, nil
}

func listTagKeys(ctx context.Context, env toolset.Env, input measurementInput) (any, error) {
	measurement, err := quote(input.Measurement)
	if err != nil {
		return nil, err
	}
	ref, items, partial, err := names(ctx, env, "SHOW TAG KEYS FROM "+measurement, input.Search, column("tagKey"))
	if err != nil {
		return nil, err
	}
	items, resultPage := paged(items, input.Limit, partial)
	return &tagsOutput{Datasource: ref, Tags: items, page: resultPage}, nil
}

func listTagValues(ctx context.Context, env toolset.Env, input tagInput) (any, error) {
	measurement, err := quote(input.Measurement)
	if err != nil {
		return nil, err
	}
	tag, err := quote(input.Tag)
	if err != nil {
		return nil, err
	}
	ref, items, partial, err := names(ctx, env, "SHOW TAG VALUES FROM "+measurement+" WITH KEY = "+tag, input.Search, column("value"))
	if err != nil {
		return nil, err
	}
	items, resultPage := paged(items, input.Limit, partial)
	return &valuesOutput{Datasource: ref, Values: items, page: resultPage}, nil
}

type queryInput struct {
	Query    string `json:"query"`
	Language string `json:"language,omitempty"`
	Limit    int    `json:"limit,omitempty"`
}

type seriesOutput struct {
	Name    string            `json:"name"`
	Tags    map[string]string `json:"tags,omitempty"`
	Columns []string          `json:"columns"`
	Rows    [][]any           `json:"rows"`
	// Total is the number of rows that InfluxDB returned for the series.
	Total     int  `json:"total"`
	Truncated bool `json:"truncated"`
}

type influxQLOutput struct {
	Datasource toolset.Ref    `json:"datasource"`
	Language   string         `json:"language"`
	Series     []seriesOutput `json:"series"`
	// SeriesCount is the number of series that InfluxDB returned.
	SeriesCount int      `json:"seriesCount"`
	Truncated   bool     `json:"truncated"`
	Warnings    []string `json:"warnings,omitempty"`
}

type sqlOutput struct {
	Datasource toolset.Ref      `json:"datasource"`
	Language   string           `json:"language"`
	Rows       []map[string]any `json:"rows"`
	page
}

func runQuery(ctx context.Context, env toolset.Env, input queryInput) (any, error) {
	if strings.TrimSpace(input.Query) == "" {
		return nil, errors.New("query can't be empty")
	}
	ref, c, err := resolve(ctx, env)
	if err != nil {
		return nil, err
	}
	language := input.Language
	if language == "" {
		language = languageInfluxQL
		if c.Version() == datasource.VersionV3 {
			language = languageSQL
		}
	}
	var output any
	if language == languageSQL {
		output, err = querySQL(ctx, c, ref, input)
	} else {
		output, err = queryInfluxQL(ctx, c, ref, input)
	}
	if errors.Is(err, toolset.ErrResponseTooLarge) {
		return nil, fmt.Errorf("%w: narrow the time range, select fewer fields or aggregate", err)
	}
	return output, err
}

func querySQL(ctx context.Context, c *client.Client, ref toolset.Ref, input queryInput) (any, error) {
	rows, err := c.SQL(ctx, input.Query)
	if err != nil {
		return nil, err
	}
	if rows == nil {
		rows = []map[string]any{}
	}
	rows, resultPage := truncate(rows, input.Limit, defaultRowsLimit, maxRowsLimit)
	return &sqlOutput{Datasource: ref, Language: languageSQL, Rows: rows, page: resultPage}, nil
}

func queryInfluxQL(ctx context.Context, c *client.Client, ref toolset.Ref, input queryInput) (any, error) {
	series, err := c.InfluxQL(ctx, input.Query)
	if err != nil {
		return nil, err
	}
	output := &influxQLOutput{Datasource: ref, Language: languageInfluxQL, Series: []seriesOutput{}, SeriesCount: len(series), Truncated: len(series) > maxSeries}
	for i, s := range series {
		if s.Partial && output.Warnings == nil {
			output.Truncated = true
			output.Warnings = []string{"InfluxDB returned only the first rows (max-row-limit): narrow the query"}
		}
		if i >= maxSeries {
			continue
		}
		rows, resultPage := truncate(s.Values, input.Limit, defaultRowsLimit, maxRowsLimit)
		if rows == nil {
			rows = [][]any{}
		}
		truncated := resultPage.Truncated || s.Partial
		output.Truncated = output.Truncated || truncated
		output.Series = append(output.Series, seriesOutput{
			Name: s.Name, Tags: s.Tags, Columns: s.Columns, Rows: rows, Total: resultPage.Total, Truncated: truncated,
		})
	}
	return output, nil
}
