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

import { assertReadOnlyInfluxQL } from './read-only-influxql';

describe('assertReadOnlyInfluxQL', () => {
  it.each([
    'SELECT * FROM cpu',
    "  select value from \"into;drop\" where host = 'a;b\\'c' ;",
    'SHOW MEASUREMENTS',
    'EXPLAIN ANALYZE SELECT * FROM cpu',
    '-- drop; into\nSELECT 1 FROM cpu /* ; DROP DATABASE x */',
    'SELECT * FROM /c;pu/ WHERE host =~ /a;b\\/c/ GROUP BY /ho;st/',
    'SELECT value / 2 / 4 FROM cpu',
    'SELECT * FROM mydb.rp./cpu;1.*/ WHERE x > 2.5',
    'SELECT * FROM "mydb"."rp"./c;pu/',
  ])('allows %s', (query) => {
    expect(() => assertReadOnlyInfluxQL(query)).not.toThrow();
  });

  it.each([
    'DROP DATABASE testdb',
    'delete from cpu',
    'CREATE DATABASE x',
    'SELECT * INTO copy FROM cpu',
    'SELECT * FROM cpu; DROP DATABASE testdb',
    'SHOW DATABASES;;DROP DATABASE testdb',
    '/* SELECT */ DROP DATABASE testdb',
    'SELECT value / 2; DROP DATABASE testdb; SELECT value / 2 FROM cpu',
    "SELECT 'a\\\\'; DROP DATABASE testdb",
    'SELECT 1 FROM cpu --\n; DROP DATABASE testdb',
    'SELECT 1 FROM cpu -- x\r; DROP DATABASE testdb',
    // The dot belongs to the number: these are divisions, not regular expressions hiding what is between them
    'SELECT value*2./2 FROM cpu; DROP DATABASE testdb; SELECT value*2./2 FROM cpu',
    'SELECT value*2. /2 INTO copy FROM cpu WHERE x = 2./2',
    '',
  ])('rejects %s', (query) => {
    expect(() => assertReadOnlyInfluxQL(query)).toThrow('Only read-only queries are allowed');
  });
});
