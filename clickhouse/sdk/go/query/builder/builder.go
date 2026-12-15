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

// Package builder holds the state of the query builder of the ClickHouse query editors. It is saved with the query
// the builder wrote, so that the builder can edit the query again: the query is the statement that runs.
package builder

// Format of the result of a time series query written by the builder.
type Format string

const (
	// FormatTimeSeries returns a point per interval. It is the default.
	FormatTimeSeries Format = "time_series"
	// FormatTable returns a row per group, over the whole time range.
	FormatTable Format = "table"
)

// Operator of a filter.
type Operator string

const (
	OperatorEqual          Operator = "="
	OperatorNotEqual       Operator = "!="
	OperatorLess           Operator = "<"
	OperatorLessOrEqual    Operator = "<="
	OperatorGreater        Operator = ">"
	OperatorGreaterOrEqual Operator = ">="
	// OperatorIn and OperatorNotIn take a list of values separated by commas.
	OperatorIn    Operator = "in"
	OperatorNotIn Operator = "not in"
	// OperatorContains and OperatorNotContains look for a text, whatever its case.
	OperatorContains    Operator = "contains"
	OperatorNotContains Operator = "not contains"
	// OperatorMatches and OperatorNotMatches take a regular expression.
	OperatorMatches    Operator = "matches"
	OperatorNotMatches Operator = "not matches"
)

// Function adding up the rows of an interval.
type Function string

const (
	FunctionCount Function = "count"
	// FunctionRate is the number of rows per second.
	FunctionRate          Function = "rate"
	FunctionCountDistinct Function = "count_distinct"
	FunctionSum           Function = "sum"
	FunctionAvg           Function = "avg"
	FunctionMin           Function = "min"
	FunctionMax           Function = "max"
	FunctionP50           Function = "p50"
	FunctionP90           Function = "p90"
	FunctionP95           Function = "p95"
	FunctionP99           Function = "p99"
)

// Filter is a condition the rows of a query have to meet.
type Filter struct {
	// Column, or expression such as "SpanAttributes['http.method']", the filter compares.
	Column   string   `json:"column" yaml:"column"`
	Operator Operator `json:"operator" yaml:"operator"`
	// Value the column is compared with, written as a string literal. A reference to a variable, e.g. "$service",
	// matches every selected value of the variable.
	Value string `json:"value" yaml:"value"`
}

// Aggregation is a value of a time series query.
type Aggregation struct {
	Function Function `json:"function" yaml:"function"`
	// Column, or expression, the function reads. Not used by FunctionCount and FunctionRate.
	Column string `json:"column,omitempty" yaml:"column,omitempty"`
	// Alias is the name of the value column of the result.
	Alias string `json:"alias,omitempty" yaml:"alias,omitempty"`
}

// Spec is the state of the query builder.
type Spec struct {
	// Table the query reads: "table" or "database.table".
	Table string `json:"table" yaml:"table"`
	// TimeColumn is the column, or expression, holding the time of the rows.
	TimeColumn string   `json:"timeColumn,omitempty" yaml:"timeColumn,omitempty"`
	Filters    []Filter `json:"filters,omitempty" yaml:"filters,omitempty"`
	// Format, Aggregations and GroupBy are the ones of time series queries.
	Format       Format        `json:"format,omitempty" yaml:"format,omitempty"`
	Aggregations []Aggregation `json:"aggregations,omitempty" yaml:"aggregations,omitempty"`
	GroupBy      []string      `json:"groupBy,omitempty" yaml:"groupBy,omitempty"`
	// Columns are the columns, or expressions, of the result of a log query.
	Columns []string `json:"columns,omitempty" yaml:"columns,omitempty"`
	// Limit is the maximum number of rows: of logs, or of the groups of a table.
	Limit int `json:"limit,omitempty" yaml:"limit,omitempty"`
	// Exemplars tells that the exemplar query of a time series query is written by the builder: the rows with the
	// highest value of each interval, with their trace, e.g. the slowest spans for a percentile of their duration.
	Exemplars bool `json:"exemplars,omitempty" yaml:"exemplars,omitempty"`
}
