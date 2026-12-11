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
import { replaceVariable, replaceVariables } from '@perses-dev/plugin-system';
import type { DurationString, TimeSeries } from '@perses-dev/spec';
import { convertTimeToDuration, formatDuration, parseDurationString } from '@perses-dev/spec';
import { milliseconds } from 'date-fns';

import type { LokiClient } from '../../model/loki-client';
import { toUnixSeconds } from '../../model/loki-client';
import type { LokiMatrixResult, LokiVectorResult } from '../../model/loki-client-types';
import { DEFAULT_DATASOURCE } from '../constants';
import type { LokiTimeSeriesQuerySpec } from './loki-time-series-query-types';

export type LokiMatrixResponse = {
  resultType: 'matrix';
  result: LokiMatrixResult[];
};

// Constants for Loki step calculation
const MAX_LOKI_DATA_POINTS = 10000; // Similar to Prometheus
const DEFAULT_MIN_STEP_SECONDS = 15; // 15 seconds default minimum

/**
 * Converts a duration string (like "15s", "1m") to seconds
 */
function getDurationStringSeconds(durationString?: DurationString): number | undefined {
  if (!durationString) return undefined;

  const duration = parseDurationString(durationString);
  const ms = milliseconds(duration);
  return Math.floor(ms / 1000);
}

/**
 * Calculates appropriate step for Loki range queries
 */
function getLokiRangeStep(
  startMs: number,
  endMs: number,
  minStepSeconds = DEFAULT_MIN_STEP_SECONDS,
  suggestedStepMs = 0,
): number {
  const suggestedStepSeconds = suggestedStepMs / 1000;
  const queryRangeSeconds = (endMs - startMs) / 1000;

  let safeStep = queryRangeSeconds / MAX_LOKI_DATA_POINTS;
  if (safeStep > 1) {
    safeStep = Math.ceil(safeStep);
  }

  return Math.max(suggestedStepSeconds, minStepSeconds, safeStep);
}

function replaceLokiBuiltinVariables(query: string, stepMs: number): string {
  const updatedQuery = replaceVariable(query, '__interval_ms', stepMs.toString());
  return replaceVariable(updatedQuery, '__interval', formatDuration(convertTimeToDuration(stepMs)));
}

function convertMatrixToTimeSeries(matrix: LokiMatrixResult[]): TimeSeries[] {
  return matrix.map((series) => {
    const name = Object.entries(series.metric)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ');
    return {
      name,
      values: series.values.map(([timestamp, value]) => [
        Number(timestamp) * 1000, // Convert seconds to milliseconds
        Number(value),
      ]),
      labels: series.metric,
    };
  });
}

function convertVectorToTimeSeries(vector: LokiVectorResult[]): TimeSeries[] {
  return vector.map((series) => {
    const name = Object.entries(series.metric)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ');
    return {
      name,
      values: [[Number(series.value[0]) * 1000, Number(series.value[1])]],
      labels: series.metric,
    };
  });
}

export const getLokiTimeSeriesData: TimeSeriesQueryPlugin<LokiTimeSeriesQuerySpec>['getTimeSeriesData'] = async (
  spec,
  context,
) => {
  if (!spec.query) {
    return {
      series: [],
      timeRange: { start: context.timeRange.start, end: context.timeRange.end },
      stepMs: DEFAULT_MIN_STEP_SECONDS * 1000,
    };
  }

  const { start, end } = context.timeRange;

  const minStepSeconds = spec.step
    ? (getDurationStringSeconds(spec.step as DurationString) ?? DEFAULT_MIN_STEP_SECONDS)
    : DEFAULT_MIN_STEP_SECONDS;
  const stepSeconds = Math.ceil(
    getLokiRangeStep(start.getTime(), end.getTime(), minStepSeconds, context.suggestedStepMs),
  );
  const stepMs = stepSeconds * 1000;

  const query = replaceVariables(replaceLokiBuiltinVariables(spec.query, stepMs), context.variableState);
  const client = (await context.datasourceStore.getDatasourceClient<LokiClient>(
    spec.datasource ?? DEFAULT_DATASOURCE,
  )) as LokiClient;

  if (context.mode === 'instant') {
    const response = await client.query({ query, time: toUnixSeconds(end) });

    if (response.data.resultType === 'vector') {
      return {
        series: convertVectorToTimeSeries(response.data.result as LokiVectorResult[]),
        timeRange: { start, end },
        stepMs,
        metadata: { executedQueryString: query },
      };
    }

    return {
      series: [],
      timeRange: { start, end },
      stepMs,
      metadata: { notices: [{ type: 'warning', message: "log streams are not supported in 'instant' mode" }] },
    };
  }

  // Range mode (default)
  // Same grid as the Prometheus plugin, so that queries of a panel share timestamps.
  const utcOffsetMs = new Date().getTimezoneOffset() * 60_000;
  const alignedStartMs = Math.floor((start.getTime() + utcOffsetMs) / stepMs) * stepMs - utcOffsetMs;
  // Rounded up to include the newest logs.
  let alignedEndMs = Math.ceil((end.getTime() + utcOffsetMs) / stepMs) * stepMs - utcOffsetMs;
  if (alignedEndMs === alignedStartMs) {
    alignedEndMs += stepMs;
  }
  const timeRange = { start: new Date(alignedStartMs), end: new Date(alignedEndMs) };

  const response = await client.queryRange({
    query,
    start: alignedStartMs.toString(),
    end: alignedEndMs.toString(),
    step: formatDuration(convertTimeToDuration(stepMs)),
  });

  if (response.data.resultType === 'matrix') {
    const convertedSeries = convertMatrixToTimeSeries(response.data.result as LokiMatrixResult[]);

    return {
      series: convertedSeries,
      timeRange,
      stepMs,
      metadata: {
        executedQueryString: query,
      },
    };
  }

  return {
    series: [],
    timeRange,
    stepMs,
  };
};
