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

// Package mcptools provides the MCP tools of the SQL datasources: discovery of the tables and their columns, and read-only queries.
package mcptools

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/perses/mcp-server/sdk/toolset"
	"github.com/perses/plugins/sql/sdk/go/client"
	"github.com/perses/plugins/sql/sdk/go/datasource"
	datasourceSQL "github.com/perses/spec/go/datasource/proxy/sql"
)

// Name is the name of the toolset: the resource that enables its tools.
const Name = "sql"

const (
	ListTablesToolName    = "perses_list_sql_tables"
	DescribeTableToolName = "perses_describe_sql_table"

	defaultListLimit = 100
	maxListLimit     = 500

	defaultColumnsLimit = 500
	maxColumnsLimit     = 1000

	QueryToolName    = "perses_query_sql"
	defaultRowsLimit = 100
	maxRowsLimit     = 1000
)

// Table and schema names can't contain control characters. The other characters are encoded by literal.
const namePattern = `^[^\x00-\x1f]+$`

var validName = regexp.MustCompile(namePattern)

// Toolset returns the toolset of the SQL datasources.
func Toolset() *toolset.Toolset {
	return &toolset.Toolset{
		Name:        Name,
		Kind:        datasource.PluginKind,
		DisplayName: "SQL",
		Parse:       client.Parse,
		Tools: []toolset.Tool{
			toolset.NewTool(readOnlyTool(ListTablesToolName, "List the tables and views of a SQL datasource (PostgreSQL, MySQL or MariaDB). PostgreSQL materialized views are not listed.",
				map[string]*jsonschema.Schema{
					"search": stringSchema("Case-insensitive substring filter on the schema-qualified name."),
					"limit":  limitSchema(defaultListLimit, maxListLimit),
				}, nil), listTables),
			toolset.NewTool(readOnlyTool(DescribeTableToolName, "List the columns of a table or view of a SQL datasource, with their types. PostgreSQL materialized views are not covered.",
				map[string]*jsonschema.Schema{
					"table":  {Type: "string", Pattern: namePattern, Description: "Table name, without schema, in its exact case."},
					"schema": {Type: "string", Pattern: namePattern, Description: "Schema of the table. Defaults to all schemas in scope."},
					"limit":  limitSchema(defaultColumnsLimit, maxColumnsLimit),
				}, []string{"table"}), describeTable),
			toolset.NewTool(readOnlyTool(QueryToolName, "Run a read-only query on a SQL datasource, written in the dialect of its database. "+
				"Dashboard macros such as $__timeFilter and dashboard variables are not available: write the values in the query. "+
				"Add a LIMIT to large queries, and find the tables with "+ListTablesToolName+". "+
				"Functions with side effects, such as dblink_exec, are not blocked: do not call them.",
				map[string]*jsonschema.Schema{
					"query": stringSchema("The SQL query. It must only read."),
					"limit": {
						Type: "integer", Minimum: new(1.0), Maximum: new(float64(maxRowsLimit)),
						Description: fmt.Sprintf("Maximum number of rows returned (default %d, max %d). It only shortens the result: "+
							"the database still runs the whole query, so add a LIMIT to the query to read less.", defaultRowsLimit, maxRowsLimit),
					},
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

type listInput struct {
	Search string `json:"search,omitempty"`
	Limit  int    `json:"limit,omitempty"`
}

type table struct {
	Schema string `json:"schema"`
	Name   string `json:"name"`
	Type   string `json:"type"`
}

type tablesOutput struct {
	Datasource toolset.Ref `json:"datasource"`
	Tables     []table     `json:"tables"`
	page
}

type describeInput struct {
	Table  string `json:"table"`
	Schema string `json:"schema,omitempty"`
	Limit  int    `json:"limit,omitempty"`
}

type column struct {
	Schema   string `json:"schema"`
	Table    string `json:"table"`
	Name     string `json:"name"`
	Type     string `json:"type"`
	Nullable bool   `json:"nullable"`
}

type columnsOutput struct {
	Datasource toolset.Ref `json:"datasource"`
	Columns    []column    `json:"columns"`
	page
}

// scope is the condition that keeps the tables of the user in information_schema.
func scope(driver datasourceSQL.Driver) string {
	if driver == datasourceSQL.DriverPostgreSQL {
		// The schemas of TimescaleDB would crowd out the tables of the user. They are named one by one, or by their
		// "_timescaledb_" prefix, so that a schema of the user with "timescaledb" in its name stays visible.
		return "table_schema NOT IN ('pg_catalog', 'information_schema') " +
			`AND table_schema NOT IN ('timescaledb_information', 'timescaledb_experimental') AND table_schema NOT LIKE '\_timescaledb\_%'`
	}
	return "table_schema = DATABASE()"
}

// literal returns name as a string literal of the database.
func literal(driver datasourceSQL.Driver, name string) string {
	if !strings.ContainsAny(name, `'\`) {
		return "'" + name + "'"
	}
	if driver == datasourceSQL.DriverPostgreSQL {
		// The backslashes of an E'...' string are escapes whatever standard_conforming_strings is.
		return "E'" + strings.NewReplacer(`\`, `\\`, `'`, `''`).Replace(name) + "'"
	}
	// How MySQL and MariaDB read a backslash depends on their sql_mode: a hexadecimal literal has nothing to escape.
	return fmt.Sprintf("_utf8mb4 X'%x'", name)
}

// run resolves the datasource of a call and runs the query that build returns for its driver.
func run(ctx context.Context, env toolset.Env, build func(datasourceSQL.Driver) string) (toolset.Ref, *client.Response, error) {
	ds, err := env.Datasource(ctx)
	if err != nil {
		return toolset.Ref{}, nil, err
	}
	settings, ok := ds.Settings().(*client.Settings)
	if !ok {
		return toolset.Ref{}, nil, fmt.Errorf("unexpected settings of %s", ds.Ref())
	}
	result, err := client.New(ds).Query(ctx, build(settings.Driver))
	return ds.Ref(), result, err
}

// text returns the value of a text column of a row.
func text(row map[string]any, name string) string {
	value, _ := row[name].(string)
	return value
}

func discoveryError(err error) error {
	if errors.Is(err, toolset.ErrResponseTooLarge) {
		return fmt.Errorf("%w: query information_schema with a WHERE clause instead", err)
	}
	return err
}

func listTables(ctx context.Context, env toolset.Env, input listInput) (any, error) {
	// The names are aliased: MySQL returns the columns of information_schema in upper case otherwise.
	ref, result, err := run(ctx, env, func(driver datasourceSQL.Driver) string {
		return "SELECT table_schema AS schema_name, table_name AS table_name, table_type AS table_type FROM information_schema.tables WHERE " +
			scope(driver) + " ORDER BY table_schema, table_name"
	})
	if err != nil {
		return nil, discoveryError(err)
	}
	search := strings.ToLower(input.Search)
	tables := []table{}
	for _, row := range result.Rows {
		t := table{Schema: text(row, "schema_name"), Name: text(row, "table_name"), Type: text(row, "table_type")}
		if strings.Contains(strings.ToLower(t.Schema+"."+t.Name), search) {
			tables = append(tables, t)
		}
	}
	tables, resultPage := truncate(tables, input.Limit, defaultListLimit, maxListLimit)
	return &tablesOutput{Datasource: ref, Tables: tables, page: resultPage}, nil
}

func describeTable(ctx context.Context, env toolset.Env, input describeInput) (any, error) {
	if !validName.MatchString(input.Table) || (input.Schema != "" && !validName.MatchString(input.Schema)) {
		return nil, errors.New("table and schema names can't be empty nor contain control characters")
	}
	var postgres bool
	ref, result, err := run(ctx, env, func(driver datasourceSQL.Driver) string {
		postgres = driver == datasourceSQL.DriverPostgreSQL
		where := scope(driver) + " AND table_name = " + literal(driver, input.Table)
		if input.Schema != "" {
			where += " AND table_schema = " + literal(driver, input.Schema)
		}
		return "SELECT table_schema AS schema_name, table_name AS table_name, column_name AS column_name, data_type AS data_type, is_nullable AS is_nullable " +
			"FROM information_schema.columns WHERE " + where + " ORDER BY table_schema, table_name, ordinal_position"
	})
	if err != nil {
		if errors.Is(err, toolset.ErrResponseTooLarge) && input.Schema == "" {
			err = fmt.Errorf("%w: pass the schema of the table", err)
		}
		return nil, discoveryError(err)
	}
	if len(result.Rows) == 0 {
		hint := ""
		if postgres {
			hint = " (a PostgreSQL materialized view is not listed, but can be queried)"
		}
		return nil, fmt.Errorf("no table %q found in %s: list the tables with %s%s", input.Table, ref, ListTablesToolName, hint)
	}
	columns := make([]column, len(result.Rows))
	for i, row := range result.Rows {
		columns[i] = column{
			Schema: text(row, "schema_name"), Table: text(row, "table_name"), Name: text(row, "column_name"),
			Type: text(row, "data_type"), Nullable: text(row, "is_nullable") == "YES",
		}
	}
	// Without schema, the tables of the same name of all schemas are described.
	columns, resultPage := truncate(columns, input.Limit, defaultColumnsLimit, maxColumnsLimit)
	return &columnsOutput{Datasource: ref, Columns: columns, page: resultPage}, nil
}

type queryInput struct {
	Query string `json:"query"`
	Limit int    `json:"limit,omitempty"`
}

type queryOutput struct {
	Datasource toolset.Ref     `json:"datasource"`
	Columns    []client.Column `json:"columns"`
	// Rows are the values of the rows, in the order of Columns.
	Rows [][]any `json:"rows"`
	page
	Warnings []string `json:"warnings,omitempty"`
}

func runQuery(ctx context.Context, env toolset.Env, input queryInput) (any, error) {
	if strings.TrimSpace(input.Query) == "" {
		return nil, errors.New("query can't be empty")
	}
	ref, result, err := run(ctx, env, func(datasourceSQL.Driver) string { return input.Query })
	if errors.Is(err, toolset.ErrResponseTooLarge) {
		return nil, fmt.Errorf("%w: add a LIMIT to the query or select fewer columns", err)
	}
	if err != nil {
		return nil, err
	}
	rows, resultPage := truncate(result.Rows, input.Limit, defaultRowsLimit, maxRowsLimit)
	columns, warnings := uniqueColumns(result.Columns)
	output := &queryOutput{Datasource: ref, Columns: columns, Rows: make([][]any, len(rows)), page: resultPage, Warnings: warnings}
	for i, row := range rows {
		output.Rows[i] = make([]any, len(columns))
		for j, c := range columns {
			output.Rows[i][j] = row[c.Name]
		}
	}
	return output, nil
}

// uniqueColumns returns one column per name, and a warning for each name of several columns. The proxy returns a row as
// an object, in which these columns share the value of the last one: repeating it would multiply the size of the result.
func uniqueColumns(columns []client.Column) ([]client.Column, []string) {
	unique := []client.Column{}
	var warnings []string
	index := map[string]int{}
	warned := map[string]bool{}
	for _, c := range columns {
		i, seen := index[c.Name]
		if !seen {
			index[c.Name] = len(unique)
			unique = append(unique, c)
			continue
		}
		unique[i] = c
		if !warned[c.Name] {
			warned[c.Name] = true
			warnings = append(warnings, fmt.Sprintf("several columns are named %q: only one of them is returned, give each an alias", c.Name))
		}
	}
	return unique, warnings
}
