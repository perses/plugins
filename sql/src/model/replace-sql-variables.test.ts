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

import { replaceSQLVariables } from './replace-sql-variables';

const state = {
  host: { value: 'web-1', loading: false },
  hosts: { value: ['web-1', "o'hara"], loading: false },
  path: { value: 'C:\\temp\\', loading: false },
  all: { value: '%', customAllValue: '%', loading: false },
  unset: { value: null, loading: false },
};

describe('replaceSQLVariables', () => {
  it('inserts a single value without quotes, escaping the ones in it', () => {
    expect(replaceSQLVariables("host = '$host' OR host = '${host}'", state)).toBe("host = 'web-1' OR host = 'web-1'");
    expect(replaceSQLVariables("'$name'", { name: { value: "O'Brien", loading: false } })).toBe("'O''Brien'");
  });

  it('turns several values into a list of quoted strings', () => {
    expect(replaceSQLVariables('host IN ($hosts)', state)).toBe("host IN ('web-1','o''hara')");
  });

  it.each([
    ['postgres', "'C:\\temp\\'"],
    ['mysql', "'C:\\\\temp\\\\'"],
    ['mariadb', "'C:\\\\temp\\\\'"],
  ] as const)('escapes backslashes only where %s reads them as escapes', (driver, expected) => {
    expect(replaceSQLVariables("'$path'", state, driver)).toBe(expected);
  });

  it('applies the format asked for', () => {
    expect(replaceSQLVariables('${hosts:raw}', state)).toBe("web-1,o'hara");
    expect(replaceSQLVariables('${host:singlequote}', state)).toBe("'web-1'");
  });

  it('inserts the custom value of "All" as it is', () => {
    expect(replaceSQLVariables("host LIKE '$all'", state)).toBe("host LIKE '%'");
  });

  it('leaves the macros, unknown names and variables without a value alone', () => {
    const query = '$__timeFilter(time) AND $unknown AND ${unset} AND $1';

    expect(replaceSQLVariables(query, state)).toBe(query);
  });

  it('does not replace a variable inside the value of another one', () => {
    const nested = { a: { value: '$b', loading: false }, b: { value: 'x', loading: false } };

    expect(replaceSQLVariables('$a $b', nested)).toBe('$b x');
  });
});
