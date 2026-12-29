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
import { replaceInfluxDBVariables as replace } from './replace-influxdb-variables';

const state = {
  host: { value: "o'neil.1", loading: false },
  hosts: { value: ['a.b', 'c"d'], loading: false },
  all: { value: ['a'], customAllValue: '.*', loading: false },
};

describe('replaceInfluxDBVariables', () => {
  it('escapes InfluxQL strings and regular expressions differently', () => {
    expect(replace("SELECT v FROM m WHERE h = '$host'", state, 'influxql')).toBe(
      "SELECT v FROM m WHERE h = 'o\\'neil.1'",
    );
    expect(replace('SELECT v FROM m WHERE h =~ /^${host}$/', state, 'influxql')).toBe(
      "SELECT v FROM m WHERE h =~ /^o'neil\\.1$/",
    );
    expect(replace('SELECT v FROM m WHERE h =~ /^$hosts$/', state, 'influxql')).toBe(
      'SELECT v FROM m WHERE h =~ /^(a\\.b|c"d)$/',
    );
  });

  it('writes lists for SQL and Flux', () => {
    expect(replace("h = '$host' AND g IN ($hosts)", state, 'sql')).toBe("h = 'o''neil.1' AND g IN ('a.b','c\"d')");
    expect(replace('contains(set: [$hosts])', state, 'flux')).toBe('contains(set: ["a.b","c\\"d"])');
  });

  it('does not let a value interpolate an expression into a Flux string', () => {
    const variables = { v: { value: 'a${string(v: 1)}\\${b}', loading: false } };
    expect(replace('r.host == "$v"', variables, 'flux')).toBe('r.host == "a\\${string(v: 1)}\\\\\\${b}"');
  });

  it('keeps unknown names, formats and the custom value of All', () => {
    expect(replace('$__timeFrom $nope', state, 'sql')).toBe('$__timeFrom $nope');
    expect(replace('${host:raw}', state, 'sql')).toBe("o'neil.1");
    expect(replace('/$all/', state, 'influxql')).toBe('/.*/');
  });

  it('cannot turn a value into a second statement', async () => {
    const queries = ["'; DROP DATABASE d; --", '\\', '/; DROP DATABASE d; /'].flatMap((value) =>
      ["SELECT v FROM m WHERE h = '$v'", 'SELECT v FROM m WHERE h =~ /^$v$/'].map((query) =>
        replace(query, { v: { value, loading: false } }, 'influxql'),
      ),
    );
    await Promise.all(queries.map((query) => expect(assertReadOnlyInfluxQL(query)).resolves.toBeUndefined()));
  });
});
