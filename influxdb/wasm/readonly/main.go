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

//go:build js && wasm

// The WebAssembly build of the read-only check of InfluxQL, for the browser. It registers the function
// persesAssertReadOnlyInfluxQL, which returns why a query is refused, or an empty string.
package main

import (
	"syscall/js"

	"github.com/perses/plugins/influxdb/sdk/go/readonly"
)

func main() {
	js.Global().Set("persesAssertReadOnlyInfluxQL", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if err := readonly.AssertReadOnlyInfluxQL(args[0].String()); err != nil {
			return err.Error()
		}
		return ""
	}))
	// Keep the program, and so the function, alive.
	select {}
}
