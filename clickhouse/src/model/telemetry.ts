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

/** Where the logs of a datasource are, and the role of their columns. */
export interface ClickHouseLogsSettings {
  /** Table of the logs: `table` or `database.table`. */
  table?: string;
  /** Column holding the time of a log. */
  timeColumn?: string;
  /** Column holding the line of a log. */
  bodyColumn?: string;
  /** Column holding the service that wrote a log: the logs around a log are the ones of its service. */
  serviceColumn?: string;
  /** Column holding the ID of the trace a log was written in. */
  traceIdColumn?: string;
}

/** Where the traces of a datasource are. */
export interface ClickHouseTracesSettings {
  /** Table of the spans, in the schema of the ClickHouse exporter of the OpenTelemetry Collector. */
  table?: string;
}

/** Where the telemetry of a datasource is, every setting resolved. */
export interface ClickHouseTelemetry {
  logs: Required<ClickHouseLogsSettings>;
  traces: Required<ClickHouseTracesSettings>;
}

/** The tables and the columns written by the ClickHouse exporter of the OpenTelemetry Collector. */
export const DEFAULT_TELEMETRY: ClickHouseTelemetry = {
  logs: {
    table: 'otel_logs',
    timeColumn: 'Timestamp',
    bodyColumn: 'Body',
    serviceColumn: 'ServiceName',
    traceIdColumn: 'TraceId',
  },
  traces: { table: 'otel_traces' },
};

function resolve<Settings extends object>(
  defaults: Required<Settings>,
  settings: Settings | undefined,
): Required<Settings> {
  const resolved = { ...defaults };
  for (const [key, value] of Object.entries(settings ?? {})) {
    if (typeof value === 'string' && value.trim() !== '') (resolved as Record<string, string>)[key] = value.trim();
  }
  return resolved;
}

/** resolveTelemetry returns the telemetry settings of a datasource, the unset ones being the OpenTelemetry ones. */
export function resolveTelemetry(spec: {
  logs?: ClickHouseLogsSettings;
  traces?: ClickHouseTracesSettings;
}): ClickHouseTelemetry {
  return {
    logs: resolve(DEFAULT_TELEMETRY.logs, spec.logs),
    traces: resolve(DEFAULT_TELEMETRY.traces, spec.traces),
  };
}

/** telemetryOf returns the telemetry settings of the datasource of a client: the OpenTelemetry ones by default. */
export function telemetryOf(client: { telemetry?: ClickHouseTelemetry } | undefined): ClickHouseTelemetry {
  return client?.telemetry ?? DEFAULT_TELEMETRY;
}
