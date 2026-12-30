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
import { replaceVariables } from '@perses-dev/plugin-system';
import type { Notice } from '@perses-dev/spec';

import type { IoTDBClient } from '../../model/iotdb-client';
import { MAX_ROWS, formatIoTDBDateTime, replaceTimeRangePlaceholders } from '../../model/iotdb-client';
import { DEFAULT_DATASOURCE } from '../constants';
import { MAX_SERIES, buildTimeSeries, inferStepMs } from '../iotdb-query-data-model';
import type { IoTDBTimeSeriesQuerySpec } from './iotdb-query-types';

export const getTimeSeriesData: TimeSeriesQueryPlugin<IoTDBTimeSeriesQuerySpec>['getTimeSeriesData'] = async (
  spec,
  context,
  abortSignal,
) => {
  if (spec.query === undefined || spec.query === null || spec.query.trim() === '') {
    return { series: [] };
  }

  const { start, end } = context.timeRange;
  const query = replaceVariables(spec.query, context.variableState);
  const database = spec.database ? replaceVariables(spec.database, context.variableState) : undefined;
  const startTime = formatIoTDBDateTime(start);
  const endTime = formatIoTDBDateTime(end);
  const executedQueryString = replaceTimeRangePlaceholders(query, startTime, endTime);

  const client = (await context.datasourceStore.getDatasourceClient(
    spec.datasource ?? DEFAULT_DATASOURCE,
  )) as IoTDBClient;

  const response = await client.query({
    query,
    database,
    start: startTime,
    end: endTime,
    signal: abortSignal,
  });
  if (response.status === 'error') {
    throw new Error(response.error ?? 'IoTDB query failed');
  }
  if (response.data === undefined) {
    throw new Error('IoTDB query returned no data');
  }

  const data = response.data;
  const result = buildTimeSeries(data, spec.labelColumns ?? []);
  let series = result.series;
  const notices: Notice[] = [];

  if (!result.hasTimeColumn) {
    notices.push({
      type: 'warning',
      message: 'The IoTDB query result has no time column. Select the time column in the query.',
    });
  }
  if (result.skippedRows > 0) {
    notices.push({
      type: 'warning',
      message: `${result.skippedRows} row(s) were skipped because their time column could not be parsed.`,
    });
  }
  if (data.rows.length > 0 && result.valueColumnCount === 0) {
    notices.push({ type: 'warning', message: 'No numeric columns: select numeric fields as values.' });
  }
  if (data.truncated) {
    notices.push({
      type: 'warning',
      message: `Results reached the row limit of ${MAX_ROWS}; add a LIMIT or narrow the time range.`,
    });
  }
  if (series.length > MAX_SERIES) {
    notices.push({
      type: 'warning',
      message: `Results were split into ${series.length} series; only the first ${MAX_SERIES} are shown. Drop high-cardinality label columns or cast them to a number.`,
    });
    series = series.slice(0, MAX_SERIES);
  }

  return {
    series,
    timeRange: { start, end },
    stepMs: inferStepMs(series),
    metadata: {
      executedQueryString,
      ...(notices.length > 0 && { notices }),
    },
  };
};
