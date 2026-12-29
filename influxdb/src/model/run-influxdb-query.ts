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

import type { TimeSeriesQueryPlugin } from '@perses-dev/plugin-system';
import { datasourceSelectValueToSelector } from '@perses-dev/plugin-system';

import type {
  InfluxDBClient,
  InfluxDBSQLRow,
  InfluxDBV1Response,
} from '../datasources/influxdb-datasource/influxdb-datasource-types';
import { DATASOURCE_KIND, DEFAULT_DATASOURCE } from '../queries/constants';
import type { InfluxDBTimeSeriesQuerySpec } from '../queries/influxdb-time-series-query/influxdb-time-series-query-types';
import { replaceInfluxDBBuiltinVariables } from './replace-influxdb-builtin-variables';
import { replaceInfluxDBVariables } from './replace-influxdb-variables';

const DEFAULT_INTERVAL_MS = 30_000;
// InfluxQL and Flux return a null for every empty bucket, which breaks the lines of the chart when the
// interval is shorter than the collection interval of the data. The minimum step of the query overrides it.
const DEFAULT_MIN_STEP_SECONDS = 10;

type QueryContext = Parameters<TimeSeriesQueryPlugin<InfluxDBTimeSeriesQuerySpec>['getTimeSeriesData']>[1];

export type InfluxDBResult = { query: string; intervalMs: number } & (
  | { language: 'influxql'; response: InfluxDBV1Response }
  | { language: 'sql'; response: InfluxDBSQLRow[] }
  | { language: 'flux'; response: string }
);

/** Runs the query of the spec and returns the result as the database gives it. */
export async function runInfluxDBQuery(
  spec: InfluxDBTimeSeriesQuerySpec,
  context: Pick<QueryContext, 'timeRange' | 'datasourceStore' | 'variableState' | 'suggestedStepMs'>,
  signal?: AbortSignal,
): Promise<InfluxDBResult> {
  const selector =
    datasourceSelectValueToSelector(
      spec.datasource ?? DEFAULT_DATASOURCE,
      context.variableState,
      await context.datasourceStore.listDatasourceSelectItems(DATASOURCE_KIND),
    ) ?? DEFAULT_DATASOURCE;
  const client = await context.datasourceStore.getDatasourceClient<InfluxDBClient>(selector);

  const language = spec.queryLanguage ?? (client.version === 'v1' ? 'influxql' : 'sql');
  const minStepMs = (spec.minStep ?? DEFAULT_MIN_STEP_SECONDS) * 1000;
  // Whole seconds, so that intervals stay readable and timestamps line up.
  const suggestedMs = Math.ceil((context.suggestedStepMs ?? DEFAULT_INTERVAL_MS) / 1000) * 1000;
  const intervalMs = Math.max(minStepMs, suggestedMs);
  // Builtin macros first, so that a dashboard variable of the same name cannot shadow them.
  const query = replaceInfluxDBVariables(
    replaceInfluxDBBuiltinVariables(spec.query, context.timeRange, intervalMs, language),
    context.variableState,
    language,
  );
  const info = { query, intervalMs };

  switch (language) {
    case 'influxql':
      return { ...info, language, response: await client.queryInfluxQL(query, signal) };
    case 'sql':
      return { ...info, language, response: await client.querySQL(query, signal) };
    case 'flux':
      return { ...info, language, response: await client.queryFlux(query, signal) };
  }
}
