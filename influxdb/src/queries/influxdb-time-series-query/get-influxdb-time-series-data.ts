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
import { parseVariables, replaceVariables } from '@perses-dev/plugin-system';

import { parseFluxCsv } from '../../model/parse-flux-csv';
import { parseInfluxQLResponse, truncationWarning } from '../../model/parse-influxql';
import { parseSQLResponse } from '../../model/parse-sql';
import { runInfluxDBQuery } from '../../model/run-influxdb-query';
import type { InfluxDBResult } from '../../model/run-influxdb-query';
import type { ParsedSeries } from '../../model/series';
import { toTimeSeries } from '../../model/series';
import { alignToTimeGrid } from '../../model/time-grid';
import type { InfluxDBTimeSeriesQuerySpec } from './influxdb-time-series-query-types';

type Plugin = TimeSeriesQueryPlugin<InfluxDBTimeSeriesQuerySpec>;

function parseResult(result: InfluxDBResult, spec: InfluxDBTimeSeriesQuerySpec): ParsedSeries[] {
  switch (result.language) {
    case 'influxql':
      return parseInfluxQLResponse(result.response, spec);
    case 'sql':
      return parseSQLResponse(result.response, spec);
    case 'flux':
      return parseFluxCsv(result.response);
  }
}

export const getTimeSeriesData: Plugin['getTimeSeriesData'] = async (spec, context, abortSignal) => {
  if (!spec.query) {
    return { series: [] };
  }

  const result = await runInfluxDBQuery(spec, context, abortSignal);
  const parsed = parseResult(result, spec);
  const seriesNameFormat = spec.seriesNameFormat && replaceVariables(spec.seriesNameFormat, context.variableState);

  const warning = result.language === 'influxql' ? truncationWarning(result.response) : undefined;

  // A table lists the values themselves, so only a chart needs them to fit its steps
  const { series, timeRange, stepMs } =
    context.mode === 'instant'
      ? { series: parsed, timeRange: context.timeRange, stepMs: result.intervalMs }
      : alignToTimeGrid(parsed, context.timeRange, result.intervalMs);

  return {
    series: series.map((s) => toTimeSeries(s, seriesNameFormat)),
    timeRange,
    stepMs,
    metadata: {
      executedQueryString: result.query,
      notices: warning ? [{ type: 'warning', message: warning }] : undefined,
    },
  };
};

export const dependsOn: NonNullable<Plugin['dependsOn']> = (spec) => {
  const datasourceVariables = typeof spec.datasource === 'string' ? parseVariables(spec.datasource) : [];
  return {
    variables: [
      ...new Set([
        ...parseVariables(spec.query ?? ''),
        ...parseVariables(spec.seriesNameFormat ?? ''),
        ...datasourceVariables,
      ]),
    ],
  };
};
