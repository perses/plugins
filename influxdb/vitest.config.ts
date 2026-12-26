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

import { resolve } from 'node:path';

import { mergeConfig } from 'vitest/config';

import { definePackageVitestConfig } from '../vitest.shared.ts';

export default mergeConfig(definePackageVitestConfig({ packageDir: import.meta.dirname }), {
  resolve: {
    alias: [
      {
        find: /^\.\/read-only-wasm-source$/,
        replacement: resolve(import.meta.dirname, 'src/model/read-only-wasm-source.test.node.ts'),
      },
    ],
  },
});
