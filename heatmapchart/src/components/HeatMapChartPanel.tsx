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

import { Stack, Typography } from '@mui/material';
import type { PanelProps } from '@perses-dev/plugin-system';
import type { TimeScale, TimeSeries, TimeSeriesData } from '@perses-dev/spec';
import merge from 'lodash/merge';
import type { ReactElement } from 'react';
import { useMemo } from 'react';

import type { HeatMapChartOptions } from '../heat-map-chart-model';
import { DEFAULT_FORMAT } from '../heat-map-chart-model';
import {
  findNearestTimestampIndex,
  generateCompleteTimestamps,
  getCommonTimeScaleForQueries,
  getHeatMapExemplarData,
} from '../utils';
import type { HeatMapExemplarDataItem } from '../utils';
import type { HeatMapDataItem } from './HeatMapChart';
import { HeatMapChart } from './HeatMapChart';

/**
 * Helper function to get the effective lower bound for log scale.
 * For values <= 0, we use a small fraction of the upper bound.
 */
const getEffectiveLowerBound = (lowerBound: number, upperBound: number): number => {
  if (lowerBound > 0) {
    return lowerBound;
  }
  // For log scales with non-positive lower bounds, use a small fraction of upper bound
  // This ensures the bucket is still visible on the log scale
  return upperBound * 0.001;
};

interface HeatMapPanelData {
  data: HeatMapDataItem[];
  exemplarData: HeatMapExemplarDataItem[];
  xAxisCategories: number[];
  min?: number;
  max?: number;
  countMin: number;
  countMax: number;
  timeScale?: TimeScale;
}

const EMPTY_PANEL_DATA: HeatMapPanelData = {
  data: [],
  exemplarData: [],
  xAxisCategories: [],
  min: 0,
  max: 0,
  countMin: 0,
  countMax: 0,
  timeScale: undefined,
};

export type HeatMapChartPanelProps = PanelProps<HeatMapChartOptions, TimeSeriesData>;

export function HeatMapChartPanel(props: HeatMapChartPanelProps): ReactElement | null {
  const { spec: pluginSpec, contentDimensions, queryResults } = props;

  // ensures all default format properties set if undef
  const yAxisFormat = useMemo(() => merge({}, DEFAULT_FORMAT, pluginSpec.yAxisFormat), [pluginSpec.yAxisFormat]);
  const countFormat = useMemo(() => merge({}, DEFAULT_FORMAT, pluginSpec.countFormat), [pluginSpec.countFormat]);

  const { data, exemplarData, xAxisCategories, min, max, countMin, countMax, timeScale } =
    useMemo((): HeatMapPanelData => {
      if (
        !queryResults ||
        queryResults.length !== 1 ||
        queryResults[0]!.data.series.length !== 1 ||
        queryResults[0]!.data.series[0]!.histograms === undefined
      ) {
        return EMPTY_PANEL_DATA;
      }

      const series: TimeSeries = queryResults[0]!.data.series[0]!;

      const commonTimeScale = getCommonTimeScaleForQueries(queryResults);
      const categories: number[] = generateCompleteTimestamps(commonTimeScale);

      const logBase = pluginSpec.logBase;

      // Dummy value that will be replaced at the first iteration
      let lowestBound = Infinity;
      let highestBound = -Infinity;
      let lowestCount = Infinity;
      let highestCount = -Infinity;

      const items: HeatMapDataItem[] = [];
      // Each bucket becomes a rectangle spanning [lowerBound, upperBound] at the given x index
      for (const [time, histogram] of series.histograms ?? []) {
        // Histogram timestamps are in seconds. Samples outside the time range cannot be plotted,
        // so they are skipped and do not count in the axis and color ranges either.
        const itemIndexOnXaxis = findNearestTimestampIndex(categories, time * 1000, commonTimeScale);
        if (itemIndexOnXaxis < 0) {
          continue;
        }

        for (const bucket of histogram?.buckets ?? []) {
          const [, lowerBound, upperBound, count] = bucket;
          const upperBoundFloat = parseFloat(upperBound);

          // For logarithmic scales, skip buckets that would be entirely non-positive
          if (logBase !== undefined && upperBoundFloat <= 0) {
            continue;
          }

          // For log scales, adjust non-positive lower bounds
          const lowerBoundFloat =
            logBase !== undefined
              ? getEffectiveLowerBound(parseFloat(lowerBound), upperBoundFloat)
              : parseFloat(lowerBound);
          const countFloat = parseFloat(count);

          // Open-ended buckets (e.g. "+Inf", which parseFloat reads as NaN) must not turn the
          // Y axis range into NaN/Infinity, which would push the finite cells out of the plot.
          if (Number.isFinite(lowerBoundFloat)) {
            lowestBound = Math.min(lowestBound, lowerBoundFloat);
          }
          if (Number.isFinite(upperBoundFloat)) {
            highestBound = Math.max(highestBound, upperBoundFloat);
          }
          lowestCount = Math.min(lowestCount, countFloat);
          highestCount = Math.max(highestCount, countFloat);

          items.push({
            value: [itemIndexOnXaxis, lowerBoundFloat, upperBoundFloat, countFloat],
            label: count,
          });
        }
      }

      return {
        data: items,
        // Only the exemplars of the displayed histogram series, not every group Prometheus returns.
        exemplarData: getHeatMapExemplarData(
          queryResults[0]?.data.exemplars,
          categories,
          series.labels,
          commonTimeScale,
        ),
        xAxisCategories: categories,
        min: lowestBound === Infinity ? undefined : lowestBound,
        max: highestBound === -Infinity ? undefined : highestBound,
        countMin: lowestCount,
        countMax: highestCount,
        timeScale: commonTimeScale,
      };
    }, [pluginSpec.logBase, queryResults]);

  // Use configured min/max if provided, otherwise use calculated values.
  // A non-positive min/max cannot be plotted on a logarithmic scale (log of non-positive is
  // undefined), so it falls back to the calculated value.
  const isInvalidLogBound = (bound?: number): boolean =>
    pluginSpec.logBase !== undefined && bound !== undefined && bound <= 0;
  const finalMin = isInvalidLogBound(pluginSpec.min) ? min : (pluginSpec.min ?? min);
  const finalMax = isInvalidLogBound(pluginSpec.max) ? max : (pluginSpec.max ?? max);

  // TODO: add support for multiple queries
  if (queryResults.length > 1) {
    return (
      <Stack justifyContent="center" height="100%">
        <Typography variant="body2" textAlign="center">
          Only one query at a time is supported for now
        </Typography>
      </Stack>
    );
  }

  // Mo data message handled inside chart component
  if (data.length === 0) {
    return (
      <Stack justifyContent="center" height="100%">
        <Typography variant="body2" textAlign="center">
          No data available (only native histograms are supported for now)
        </Typography>
      </Stack>
    );
  }

  if (contentDimensions === undefined) return null;

  return (
    <Stack direction="row" justifyContent="center" alignItems="center">
      <HeatMapChart
        width={contentDimensions.width}
        height={contentDimensions.height}
        data={data}
        exemplars={exemplarData}
        xAxisCategories={xAxisCategories}
        yAxisFormat={yAxisFormat}
        countFormat={countFormat}
        countMin={countMin}
        countMax={countMax}
        timeScale={timeScale}
        showVisualMap={pluginSpec.showVisualMap}
        min={finalMin}
        max={finalMax}
        logBase={pluginSpec.logBase}
      />
    </Stack>
  );
}
