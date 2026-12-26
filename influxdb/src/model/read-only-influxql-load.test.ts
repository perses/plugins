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
import { readOnlyWasm } from './read-only-wasm-source';

vi.mock('./read-only-wasm-source', () => ({ readOnlyWasm: vi.fn() }));

describe('assertReadOnlyInfluxQL without its WebAssembly', () => {
  it('refuses the query, and tries to load it again for the next one', async () => {
    vi.mocked(readOnlyWasm).mockRejectedValue(new Error('404 Not Found'));
    await expect(assertReadOnlyInfluxQL('SHOW MEASUREMENTS')).rejects.toThrow('the query was not sent');
    await expect(assertReadOnlyInfluxQL('SHOW MEASUREMENTS')).rejects.toThrow('404 Not Found');
    expect(readOnlyWasm).toHaveBeenCalledTimes(2);
  });
});
