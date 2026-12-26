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
import { datasourceSelectValueToSelector, isVariableDatasource } from '@perses-dev/plugin-system';

import type { SQLDatasourceClient } from '../datasources/sql-datasource/sql-datasource-types';
import type { SQLTimeSeriesQuerySpec } from '../queries/sql-time-series-query/sql-time-series-query-types';
import { replaceSQLBuiltinVariables } from './replace-sql-builtin-variables';
import { replaceSQLVariables } from './replace-sql-variables';

export interface SQLQueryResponse {
  columns: Array<{ name: string; type: string }>;
  rows: Array<Record<string, unknown>>;
}

type QueryContext = Parameters<TimeSeriesQueryPlugin<SQLTimeSeriesQuerySpec>['getTimeSeriesData']>[1];

/** Runs the query of the spec and returns the result as the database gives it, with the interval it was run for. */
export async function runSQLQuery(
  spec: SQLTimeSeriesQuerySpec,
  context: Pick<QueryContext, 'timeRange' | 'datasourceStore' | 'variableState'>,
  abortSignal?: AbortSignal,
): Promise<{ result: SQLQueryResponse; intervalMs: number }> {
  const { timeRange, datasourceStore } = context;

  // A datasource given as a variable has to be resolved to the datasource it currently names
  const defaultSelector = { kind: 'SQLDatasource' };
  const datasourceSelector = isVariableDatasource(spec.datasource)
    ? (datasourceSelectValueToSelector(
        spec.datasource,
        context.variableState,
        await datasourceStore.listDatasourceSelectItems('SQLDatasource'),
      ) ?? defaultSelector)
    : (spec.datasource ?? defaultSelector);

  // Get datasource client for proxy URL
  const datasourceClient = await datasourceStore.getDatasourceClient<SQLDatasourceClient>(datasourceSelector);

  if (!datasourceClient) {
    throw new Error('No datasource configured for SQL query. Please select a SQL datasource.');
  }

  const { datasourceUrl, driver } = datasourceClient.options;

  if (!datasourceUrl) {
    throw new Error('No datasource URL available. Ensure the SQL datasource is properly configured.');
  }

  // Calculate an interval based on time range, which the minimum step can only widen
  const rangeDuration = (timeRange.end.getTime() - timeRange.start.getTime()) / 1000;
  const interval = Math.max(spec.minStep ?? 0, Math.floor(rangeDuration / 1000), 1);
  const intervalMs = interval * 1000;

  // Dashboard variables go first, so that they can also name the column of a macro
  const processedQuery = replaceSQLBuiltinVariables(
    replaceSQLVariables(spec.query, context.variableState, driver),
    timeRange,
    intervalMs,
    spec.timeFormat,
  );

  // Execute query via backend proxy
  const response = await fetch(datasourceUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: processedQuery,
    }),
    signal: abortSignal,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`SQL query failed: ${response.status} ${response.statusText} - ${errorText}`);
  }

  const result = (await response.json()) as SQLQueryResponse;

  return { result, intervalMs };
}
