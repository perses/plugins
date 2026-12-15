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

import { DEFAULT_TELEMETRY, resolveTelemetry, telemetryOf } from './telemetry';

describe('resolveTelemetry', () => {
  it('reads the OpenTelemetry tables and columns unless the datasource names others', () => {
    expect(resolveTelemetry({})).toEqual(DEFAULT_TELEMETRY);
    expect(resolveTelemetry({ logs: { table: ' app.logs ', bodyColumn: 'message', serviceColumn: '  ' } })).toEqual({
      logs: { ...DEFAULT_TELEMETRY.logs, table: 'app.logs', bodyColumn: 'message' },
      traces: DEFAULT_TELEMETRY.traces,
    });
  });

  it('reads the settings of a client, the OpenTelemetry ones by default', () => {
    const telemetry = resolveTelemetry({ traces: { table: 'spans' } });
    expect(telemetryOf({ telemetry })).toBe(telemetry);
    expect(telemetryOf(undefined)).toBe(DEFAULT_TELEMETRY);
  });
});
