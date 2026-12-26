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

// Builds the WebAssembly of the read-only check of InfluxQL, and copies the script of Go which runs it. Both are
// generated: they need Go and are not committed. With --lib, copy them next to the compiled library instead.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const packageDir = resolve(import.meta.dirname, '..');
const outDir = join(packageDir, 'src', 'model', 'wasm');

if (process.argv.includes('--lib')) {
  cpSync(outDir, join(packageDir, 'dist', 'lib', 'model', 'wasm'), { recursive: true });
} else {
  mkdirSync(outDir, { recursive: true });
  const go = (args, env = {}) =>
    execFileSync('go', args, { cwd: packageDir, env: { ...process.env, ...env }, encoding: 'utf-8' });
  go(['build', '-trimpath', '-ldflags=-s -w', '-o', join(outDir, 'read-only.wasm'), './wasm/readonly'], {
    GOOS: 'js',
    GOARCH: 'wasm',
  });
  // Written rather than copied: the file of the Go toolchain is read-only, and a copy would keep that.
  const script = readFileSync(join(go(['env', 'GOROOT']).trim(), 'lib', 'wasm', 'wasm_exec.js'));
  writeFileSync(join(outDir, 'wasm_exec.js'), script);
}
