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

package model

// State of the query builder of the query editors. It is saved with the query the builder wrote, so that the
// builder can edit the query again: the query is the statement that runs.
#queryBuilder: close({
	// Table the query reads: "table" or "database.table". Empty until a table is selected.
	table: string
	// Column, or expression, holding the time of the rows: the rows are filtered on the time range with it.
	timeColumn?: string
	// Conditions the rows have to meet. Filters without a column or a value are ignored.
	filters?: [...#queryBuilderFilter]
	// Time series queries: a point per interval ("time_series", the default), or a row per group over the
	// whole time range ("table").
	format?: "time_series" | "table"
	// Time series queries: values of the result. Defaults to the number of rows.
	aggregations?: [...#queryBuilderAggregation]
	// Time series queries: columns, or expressions, the rows are grouped by.
	groupBy?: [...string]
	// Log queries: columns, or expressions, of the result. Defaults to every column of the table.
	columns?: [...string]
	// Maximum number of rows: of logs, or of the groups of a table.
	limit?: int & >=1
	// Time series queries: the exemplar query is written by the builder. The exemplars are the rows with the highest
	// value of each interval, with their trace, e.g. the slowest spans for a percentile of their duration.
	exemplars?: bool
})

#queryBuilderFilter: close({
	// Column, or expression such as "SpanAttributes['http.method']", the filter compares.
	column:   string
	operator: "=" | "!=" | "<" | "<=" | ">" | ">=" | "in" | "not in" | "contains" | "not contains" | "matches" | "not matches"
	// Value the column is compared with, written as a string literal. A reference to a variable, e.g.
	// "$service", matches every selected value of the variable.
	value: string
})

#queryBuilderAggregation: close({
	function: "count" | "rate" | "count_distinct" | "sum" | "avg" | "min" | "max" | "p50" | "p90" | "p95" | "p99"
	// Column, or expression, the function reads. Not used by "count" and "rate".
	column?: string
	// Name of the value column of the result.
	alias?: string
})
