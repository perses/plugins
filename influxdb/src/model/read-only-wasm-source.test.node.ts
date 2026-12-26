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

// Used by the tests in place of read-only-wasm-source.ts, as there is no server to fetch the file from.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function readOnlyWasm(): Promise<ArrayBuffer> {
  const bytes = await readFile(join(import.meta.dirname, 'wasm', 'read-only.wasm'));
  return new Uint8Array(bytes).buffer;
}
