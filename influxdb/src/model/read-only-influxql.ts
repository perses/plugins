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

import { readOnlyWasm } from './read-only-wasm-source';

/*
 * Comments, quoted strings and identifiers, and regular expressions. A `/` only starts a regular expression where a
 * division cannot appear, so that two divisions are not mistaken for one, hiding what is between them. After a dot, that
 * is only the case behind an identifier (`db.rp./re/`): in `2./2` the dot belongs to the number.
 */
export const SKIPPED_INFLUXQL =
  /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:\\[\s\S]|[^'\\])*'?|"(?:\\[\s\S]|[^"\\])*"?|(?<=(?:=~|!~|[,(]|(?:"|\b[A-Za-z_]\w*)\.|\b(?:select|from|by))\s*)\/(?:\\[\s\S]|[^/\\\n])*\//gi;

type Check = (query: string) => string;

/** What wasm_exec.js of Go and the program of wasm/readonly add to the global scope. */
interface GoGlobals {
  Go: new () => { importObject: WebAssembly.Imports; run(instance: WebAssembly.Instance): Promise<void> };
  persesAssertReadOnlyInfluxQL: Check;
}

let loading: Promise<Check> | undefined;

/** Start the check, which is the parser of InfluxDB compiled to WebAssembly. */
async function load(): Promise<Check> {
  // @ts-expect-error -- the script of Go has no types, it defines the global `Go`.
  await import('./wasm/wasm_exec.js');
  const globals = globalThis as unknown as GoGlobals;
  const go = new globals.Go();
  const { instance } = await WebAssembly.instantiate(await readOnlyWasm(), go.importObject);
  // The program registers the check, then waits for calls: its promise only settles when it stops.
  void go.run(instance);
  return globals.persesAssertReadOnlyInfluxQL;
}

/**
 * Throw unless the query is a single statement which only reads. InfluxDB 1.x runs statements which change data even
 * when they are sent with GET. The query is read by the parser of InfluxDB 1.x, so that it is understood as the server
 * does. This guards against such queries in dashboards, it is not a security boundary: whoever can reach the datasource
 * can send requests without the plugin, so the user of the datasource must be read-only.
 */
export async function assertReadOnlyInfluxQL(query: string): Promise<void> {
  let refusal: string;
  try {
    loading ??= load();
    refusal = (await loading)(query);
  } catch (error) {
    // Without the check, nothing is sent. The next query tries to load it again.
    loading = undefined;
    throw new Error(`The InfluxQL read-only check could not run, so the query was not sent: ${String(error)}`, {
      cause: error,
    });
  }
  if (refusal !== '') {
    throw new Error(refusal.charAt(0).toUpperCase() + refusal.slice(1));
  }
}
