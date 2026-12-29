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

// Package readonly checks queries before they are sent to InfluxDB. It is compiled to WebAssembly for the browser, so
// it must not depend on more than the check needs.
package readonly

import (
	"errors"
	"fmt"
	"strings"

	"github.com/influxdata/influxql"
)

var errNotReadOnly = errors.New("only read-only queries are allowed: a single SELECT (without INTO), SHOW or EXPLAIN statement")

// AssertReadOnlyInfluxQL returns an error unless the query is a single statement which only reads. InfluxDB 1.x runs
// statements which change data even when they are sent with GET. The query is read by the parser of InfluxDB 1.x, so
// that comments, strings, regular expressions and divisions are told apart as the server does. It is a guard, not a
// security boundary: the user of the datasource must be read-only.
func AssertReadOnlyInfluxQL(query string) error {
	parsed, err := influxql.ParseQuery(query)
	if err != nil {
		return fmt.Errorf("%w (error parsing query: %w)", errNotReadOnly, err)
	}
	if len(parsed.Statements) != 1 || !isRead(parsed.Statements[0]) {
		return errNotReadOnly
	}
	return nil
}

func isRead(statement influxql.Statement) bool {
	switch s := statement.(type) {
	case *influxql.SelectStatement:
		return s.Target == nil
	case *influxql.ExplainStatement:
		return s.Statement.Target == nil
	default:
		return strings.HasPrefix(s.String(), "SHOW ")
	}
}
