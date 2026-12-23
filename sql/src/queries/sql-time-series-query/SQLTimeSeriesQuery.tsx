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
import { datasourceSelectValueToSelector, isVariableDatasource, parseVariables } from '@perses-dev/plugin-system';
import type { TimeSeries, TimeSeriesData } from '@perses-dev/spec';

import type { SQLDatasourceClient } from '../../datasources/sql-datasource/sql-datasource-types';
import { replaceSQLBuiltinVariables } from '../../model/replace-sql-builtin-variables';
import { replaceSQLVariables } from '../../model/replace-sql-variables';
import type { SQLTimeSeriesQuerySpec } from './sql-time-series-query-types';
import { SQLTimeSeriesQueryEditor } from './SQLTimeSeriesQueryEditor';

const ZONELESS_DATETIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

// Date and time types of PostgreSQL, MySQL and MariaDB
const TIME_COLUMN_TYPE = /^(TIMESTAMPTZ|TIMESTAMP|DATETIME|DATE)$/i;

// Text types of PostgreSQL (BPCHAR is CHAR), MySQL and MariaDB
const TEXT_COLUMN_TYPE = /^(BPCHAR|CHAR|VARCHAR|NVARCHAR|(TINY|MEDIUM|LONG)?TEXT|NAME|UUID|ENUM|SET)$/i;
// Columns which are neither labels nor values: as labels they would give every row a series of its own, and as values
// they would be read as their year or hour
const NEITHER_LABEL_NOR_VALUE_TYPE = /^(TIMESTAMPTZ|TIMESTAMP|DATETIME|DATE|TIMETZ|TIME)$/i;

interface SQLQueryResponse {
  columns: Array<{ name: string; type: string }>;
  rows: Array<Record<string, unknown>>;
}

const getTimeSeriesData: TimeSeriesQueryPlugin<SQLTimeSeriesQuerySpec>['getTimeSeriesData'] = async (
  spec,
  context,
  abortSignal,
): Promise<TimeSeriesData> => {
  const { timeRange, datasourceStore } = context;

  if (!spec.query) {
    return { series: [] };
  }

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

  // Transform result to time series data
  const series = transformToTimeSeries(result, spec);
  const stepMs = inferStepMs(series, intervalMs);

  // A table lists the rows themselves, so only a chart needs them to fit its steps
  if (context.mode === 'instant') {
    return { series, timeRange, stepMs };
  }

  // The chart counts the steps from the start of the range. Start a little earlier where needed, so that the range ends
  // on a step: the newest row would otherwise be drawn after the end, where it is cut off.
  const endMs = timeRange.end.getTime();
  const startMs = endMs - Math.ceil((endMs - timeRange.start.getTime()) / stepMs) * stepMs;
  for (const s of series) {
    s.values = keepOneValuePerStep(s.values, startMs, endMs, stepMs);
  }

  return {
    series,
    timeRange: { start: new Date(startMs), end: timeRange.end },
    stepMs,
  };
};

// Share of the gaps between two rows that the step covers. The wider ones show up as gaps in the chart.
const STEP_GAP_QUANTILE = 0.9;
// Rows arrive with some jitter: a spacing that exceeds a multiple of the interval by this share of itself still counts
// as it, as long as the excess is also small next to the interval
const SPACING_TOLERANCE = 0.01;
const MAX_TOLERATED_INTERVALS = 0.1;

// The chart expects one value per step and draws a gap for every missing one. Rows are stored at whatever rate the
// database has them, so use their typical spacing: the smallest one would leave the rows of irregular data isolated
// from each other, and therefore invisible. Never go below the query interval to keep the number of steps bounded.
// A chart with several queries uses the greatest common divisor of their steps, so the step is a multiple of the query
// interval: arbitrary spacings could share a divisor of a few milliseconds only.
function inferStepMs(series: TimeSeries[], intervalMs: number): number {
  const gaps: number[] = [];
  for (const { values } of series) {
    for (let i = 1; i < values.length; i++) {
      const gap = (values[i]?.[0] ?? 0) - (values[i - 1]?.[0] ?? 0);
      if (gap > 0) {
        gaps.push(gap);
      }
    }
  }
  gaps.sort((a, b) => a - b);
  const spacing = gaps[Math.floor((gaps.length - 1) * STEP_GAP_QUANTILE)] ?? intervalMs;
  const intervals = spacing / intervalMs;
  const tolerated = Math.min(intervals * SPACING_TOLERANCE, MAX_TOLERATED_INTERVALS);
  // Rounding up, as a step narrower than the spacing leaves steps without a row, which the chart draws as gaps
  return Math.max(1, Math.ceil(intervals - tolerated)) * intervalMs;
}

// The chart draws every value at a step of its own, counting from the start of the range, so a second value within a
// step would push all the following ones to a later time. Keep the last value of each step. The rows from before the
// range share the first step for the same reason. Rows more than a range length after its end are dropped, as filling
// all the steps up to them would freeze the browser.
function keepOneValuePerStep(
  values: TimeSeries['values'],
  startMs: number,
  endMs: number,
  stepMs: number,
): TimeSeries['values'] {
  const lastMs = endMs + (endMs - startMs);
  const valueByStep = new Map(
    values
      .filter(([time]) => time <= lastMs)
      .map((value) => [Math.max(0, Math.ceil((value[0] - startMs) / stepMs)), value]),
  );
  return [...valueByStep.values()];
}

function transformToTimeSeries(result: SQLQueryResponse, spec: SQLTimeSeriesQuerySpec): TimeSeries[] {
  const { columns, rows } = result;

  if (!rows || rows.length === 0) {
    return [];
  }

  // Auto-detect time column if not specified
  const timeColumn = spec.timeColumn || detectTimeColumn(columns, spec.timeFormat);
  if (!timeColumn) {
    throw new Error('No time column found in query result');
  }
  if (!columns.some((col) => col.name === timeColumn)) {
    throw new Error(`Time column "${timeColumn}" not found in query result`);
  }

  // Unless chosen in the spec, the text columns are the labels and every other column, dates and times aside, is a value
  const candidates = columns.filter((col) => col.name !== timeColumn && !NEITHER_LABEL_NOR_VALUE_TYPE.test(col.type));
  const labelColumns =
    spec.labelColumns ??
    candidates
      .filter((col) => !spec.valueColumns?.includes(col.name) && isLabelColumn(col, rows))
      .map((col) => col.name);
  // A result can name a column twice, but a row holds it once
  const valueColumns = new Set(
    spec.valueColumns ?? candidates.filter((col) => !labelColumns.includes(col.name)).map((col) => col.name),
  );

  // Group rows by label combination
  const seriesMap = new Map<string, TimeSeries>();

  for (const row of rows) {
    const timeValue = parseTimeValue(row[timeColumn], spec.timeFormat);
    if (!Number.isFinite(timeValue)) {
      continue;
    }

    // Create label set for this row
    const labels: Record<string, string> = {};
    for (const labelCol of labelColumns) {
      if (row[labelCol] !== undefined && row[labelCol] !== null) {
        labels[labelCol] = String(row[labelCol]);
      }
    }

    // Process each value column
    for (const valueCol of valueColumns) {
      const seriesKey = JSON.stringify({ ...labels, __name__: valueCol });

      if (!seriesMap.has(seriesKey)) {
        seriesMap.set(seriesKey, {
          name: formatSeriesName(valueCol, labels),
          labels: { ...labels, __name__: valueCol },
          values: [],
        });
      }

      const series = seriesMap.get(seriesKey)!;
      const value = parseValue(row[valueCol]);

      if (!isNaN(value)) {
        series.values.push([timeValue, value]);
      }
    }
  }

  // A column without a single number, such as a text column next to the chosen labels, is not a series
  const seriesArray = Array.from(seriesMap.values()).filter((series) => series.values.length > 0);

  // Sort all series by time
  for (const series of seriesArray) {
    series.values.sort((a, b) => a[0] - b[0]);
  }

  return seriesArray;
}

// The whole text has to be a number: an address such as 10.0.0.1 must not be read as 10
function parseValue(value: unknown): number {
  const text = String(value).trim();
  return text ? Number(text) : Number.NaN;
}

// The type decides for text columns, as they can hold digits (e.g. a status code). The values decide for the types
// that are not named after text, such as booleans or the enums of PostgreSQL.
function isLabelColumn(column: SQLQueryResponse['columns'][number], rows: SQLQueryResponse['rows']): boolean {
  if (TEXT_COLUMN_TYPE.test(column.type)) {
    return true;
  }
  return rows.some((row) => {
    const value = row[column.name];
    if (value === null || value === undefined) {
      return false;
    }
    // PostgreSQL returns a numeric NaN as a string
    return typeof value === 'boolean' || (value !== 'NaN' && Number.isNaN(Number(value)));
  });
}

// The legend shows the name of the series, so it has to tell the series of one value column apart
function formatSeriesName(valueColumn: string, labels: Record<string, string>): string {
  const pairs = Object.entries(labels).map(([name, value]) => `${name}="${value}"`);
  return pairs.length > 0 ? `${valueColumn}{${pairs.join(', ')}}` : valueColumn;
}

// A column with one of the usual names wins, then one of a date or time type. Only then a name merely containing a
// keyword counts, as that also matches columns such as response_time_ms or updated_by.
function detectTimeColumn(columns: SQLQueryResponse['columns'], timeFormat: string = 'iso8601'): string | null {
  const timeKeywords = ['time', 'timestamp', 'datetime', 'date', 'created_at', 'updated_at'];
  const names = columns.map((col) => col.name);

  const exact = timeKeywords
    .map((keyword) => names.find((name) => name.toLowerCase() === keyword))
    .find((name) => name !== undefined);
  // Unix times are stored as numbers, so a date or time column cannot be the one meant then
  const typed = timeFormat === 'iso8601' ? columns.find((col) => TIME_COLUMN_TYPE.test(col.type))?.name : undefined;
  const containing = names.find((name) => timeKeywords.some((keyword) => name.toLowerCase().includes(keyword)));

  return exact ?? typed ?? containing ?? null;
}

function parseTimeValue(value: unknown, format: string = 'iso8601'): number {
  if (value instanceof Date) {
    return value.getTime();
  }

  switch (format) {
    case 'unix':
      return parseInt(String(value), 10) * 1000;
    case 'unix_ms':
      return parseInt(String(value), 10);
    case 'iso8601':
    default:
      if (typeof value === 'string') {
        // MySQL and MariaDB return DATETIME values without a time zone, which Date would read as local time.
        // The time range macros send UTC, so read them as UTC too.
        return new Date(ZONELESS_DATETIME.test(value) ? `${value.replace(' ', 'T')}Z` : value).getTime();
      }
      return typeof value === 'number' ? value : Number.NaN;
  }
}

export const SQLTimeSeriesQuery: TimeSeriesQueryPlugin<SQLTimeSeriesQuerySpec> = {
  getTimeSeriesData,
  OptionsEditorComponent: SQLTimeSeriesQueryEditor,
  createInitialOptions: () => ({
    datasource: undefined,
    query: '',
    timeFormat: 'iso8601',
  }),
  dependsOn: (spec) => {
    const datasourceVariables = isVariableDatasource(spec.datasource) ? parseVariables(spec.datasource ?? '') : [];
    return { variables: [...new Set([...parseVariables(spec.query), ...datasourceVariables])] };
  },
};
