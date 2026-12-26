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

package readonly_test

import (
	"strings"
	"testing"

	"github.com/perses/plugins/influxdb/sdk/go/readonly"
)

// The cases of src/model/read-only-influxql.test.ts, and queries which the TypeScript check gets wrong.
func TestAssertReadOnlyInfluxQL(t *testing.T) {
	for _, query := range []string{
		"SELECT * FROM cpu",
		`  select value from "into;drop" where host = 'a;b\'c' ;`,
		"SHOW MEASUREMENTS",
		"EXPLAIN ANALYZE SELECT * FROM cpu",
		"-- drop; into\nSELECT v FROM cpu WHERE a = 1 /* ; DROP DATABASE x */",
		`SELECT * FROM /c;pu/ WHERE host =~ /a;b\/c/ GROUP BY /ho;st/`,
		"SELECT value / 2 / 4 FROM cpu",
		"SELECT * FROM mydb.rp./cpu;1.*/ WHERE x > 2.5",
		`SELECT * FROM "mydb"."rp"./c;pu/`,
		"SELECT * FROM mydb../c;pu/",
	} {
		if err := readonly.AssertReadOnlyInfluxQL(query); err != nil {
			t.Errorf("%q: %v", query, err)
		}
	}
	for _, query := range []string{
		"DROP DATABASE testdb",
		"delete from cpu",
		"CREATE DATABASE x",
		"SELECT * INTO copy FROM cpu",
		"SELECT * FROM cpu; DROP DATABASE testdb",
		"SHOW DATABASES;;DROP DATABASE testdb",
		"/* SELECT */ DROP DATABASE testdb",
		"SELECT value / 2; DROP DATABASE testdb; SELECT value / 2 FROM cpu",
		`SELECT 'a\\'; DROP DATABASE testdb`,
		"SELECT 1 FROM cpu --\n; DROP DATABASE testdb",
		"SELECT 1 FROM cpu -- x\r; DROP DATABASE testdb",
		"SELECT value*2./2 FROM cpu; DROP DATABASE testdb; SELECT value*2./2 FROM cpu",
		"SELECT value*2. /2 INTO copy FROM cpu WHERE x = 2./2",
		"",
		"SELECT * FROM mydb../'/; DROP DATABASE x --'",
		`SELECT * FROM "mydb"../c'/; DROP DATABASE x --'`,
		// InfluxDB 1.8 ran the writes of these: a NUL ends a comment, a keyword can follow a number directly, and
		// a slash after "v." divides.
		"SELECT v FROM m -- \x00; DROP DATABASE victim",
		"SELECT v FROM m WHERE t = 'a' -- \x00 INTO c",
		"SELECT v+1.5into c FROM m",
		`SELECT v./ 2 FROM m WHERE h =~ /"a/; DROP DATABASE victim -- /`,
		`SELECT v../ 2 FROM m WHERE h =~ /"a/; DROP DATABASE victim -- /`,
		"EXPLAIN SELECT v INTO c FROM m",
	} {
		err := readonly.AssertReadOnlyInfluxQL(query)
		if err == nil || !strings.Contains(err.Error(), "only read-only queries are allowed") {
			t.Errorf("%q: %v", query, err)
		}
	}
}
