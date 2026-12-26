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

import { Box, Skeleton, Stack, Typography } from '@mui/material';
import type { FormatOptions } from '@perses-dev/components';
import { ErrorAlert, formatValue, useChartsTheme } from '@perses-dev/components';
import type { CalculationType, PanelProps } from '@perses-dev/plugin-system';
import { CalculationsMap, DEFAULT_CALCULATION } from '@perses-dev/plugin-system';
import type { TimeSeriesData } from '@perses-dev/spec';
import type { GaugeSeriesOption } from 'echarts';
import merge from 'lodash/merge';
import type { ReactElement } from 'react';
import { useMemo } from 'react';

import type { GaugeChartMode, GaugeChartOptions, GaugeRingOptions } from './gauge-chart-model';
import { DEFAULT_FORMAT, DEFAULT_MAX_PERCENT, DEFAULT_MAX_PERCENT_DECIMAL } from './gauge-chart-model';
import type { GaugeSeries } from './GaugeChartBase';
import { GaugeChartBase } from './GaugeChartBase';
import { convertThresholds, defaultThresholdInput } from './thresholds';

const EMPTY_GAUGE_SERIES: GaugeSeries = { label: '', value: undefined };
const GAUGE_MIN_WIDTH = 90;
const PANEL_PADDING_OFFSET = 20;
const INVALID_VALUE_SX = { overflowWrap: 'anywhere' } as const;

/**
 * Calculate responsive progress width based on panel dimensions
 */
function getResponsiveProgressWidth(width: number, height: number): number {
  const MIN_WIDTH = 10;
  const MAX_WIDTH = 48;
  const RATIO = 0.1; // 10% of the smaller dimension

  const minSize = Math.min(width, height);
  // Use RATIO of the smaller dimension as base, with reasonable min/max bounds
  return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(minSize * RATIO)));
}

/**
 * Responsive font size depending on number of characters and panel dimensions.
 * Uses clamp to ensure the text never overflows and scales appropriately with panel size.
 * (Value refers to the main number value displayed inside the gauge)
 */
function getResponsiveValueFontSize(
  value: number | null,
  format: FormatOptions,
  width: number,
  height: number,
): string {
  const MIN_SIZE = 8;
  const MAX_SIZE = 64;
  let formattedValue: string;
  if (typeof value === 'number' && !Number.isNaN(value)) {
    formattedValue = formatValue(value, format);
  } else if (typeof value === 'number' && Number.isNaN(value)) {
    formattedValue = 'Invalid numeric value';
  } else {
    formattedValue = `${value}`;
  }

  const valueTextLength = Math.max(formattedValue.length, 6); // Ensure a minimum length to avoid overly large text for short values
  const availableSpace = Math.min(width, height);
  const fontSize = availableSpace / valueTextLength;

  return `clamp(${MIN_SIZE}px, ${fontSize}px, ${MAX_SIZE}px)`;
}

/**
 * Calculate responsive title font size based on panel dimensions
 * (Title refers to the text displayed below the gauge as a legend)
 */
function getResponsiveTitleFontSize(width: number, height: number): number {
  const MIN_SIZE = 10;
  const MAX_SIZE = 16;
  const RATIO = 0.06; // Use 6% of the smaller dimension as base

  const size = Math.round(Math.min(width, height) * RATIO);
  // Scale based on panel size, with reasonable min/max bounds
  return Math.max(MIN_SIZE, Math.min(MAX_SIZE, size));
}

function useGaugeSeriesData(
  queryResults: GaugeChartPanelProps['queryResults'],
  calculation: CalculationType,
): GaugeSeries[] {
  return useMemo((): GaugeSeries[] => {
    const seriesData: GaugeSeries[] = [];

    if (!CalculationsMap[calculation]) {
      console.warn(`Invalid GaugeChart panel calculation ${calculation}, fallback to ${DEFAULT_CALCULATION}`);
    }

    const calculate = CalculationsMap[calculation] ?? CalculationsMap[DEFAULT_CALCULATION];

    for (const result of queryResults) {
      for (const timeSeries of result.data.series) {
        seriesData.push({
          value: calculate(timeSeries.values),
          label: timeSeries.formattedName ?? '',
        });
      }
    }
    return seriesData;
  }, [queryResults, calculation]);
}

interface GaugeLayoutConfig {
  thresholdMax: number;
  axisLine: GaugeSeriesOption['axisLine'];
  chartWidth: number;
  progressWidth: number;
  titleFontSize: number;
}

function computeGaugeLayout(
  width: number,
  height: number,
  seriesCount: number,
  isConcentricMode: boolean,
  format: FormatOptions,
  max: number | undefined,
  thresholds: NonNullable<GaugeChartOptions['thresholds']>,
  thresholdsColors: ReturnType<typeof useChartsTheme>['thresholds'],
): GaugeLayoutConfig {
  const thresholdMax = max ?? (format.unit === 'percent' ? DEFAULT_MAX_PERCENT : DEFAULT_MAX_PERCENT_DECIMAL);
  const axisLineColors = convertThresholds(thresholds, format, thresholdMax, thresholdsColors);

  let chartWidth = isConcentricMode || seriesCount === 0 ? width : width / seriesCount - PANEL_PADDING_OFFSET;
  if (!isConcentricMode && chartWidth < GAUGE_MIN_WIDTH && seriesCount > 1) {
    // enables horizontal scroll when charts overflow outside of panel
    chartWidth = GAUGE_MIN_WIDTH;
  }

  const progressWidth = getResponsiveProgressWidth(chartWidth, height);
  const axisLineWidth = Math.round(progressWidth * 0.2); // Axis line width is 20% of progress width
  const titleFontSize = getResponsiveTitleFontSize(chartWidth, height);

  return {
    thresholdMax,
    axisLine: {
      show: true,
      lineStyle: {
        width: axisLineWidth,
        color: axisLineColors,
      },
    },
    chartWidth,
    progressWidth,
    titleFontSize,
  };
}

interface GaugeSeriesItemProps {
  series: GaugeSeries;
  chartWidth: number;
  height: number;
  format: FormatOptions;
  axisLine: GaugeSeriesOption['axisLine'];
  thresholdMax: number;
  progressWidth: number;
  titleFontSize: number;
  mode: GaugeChartMode;
  ring?: GaugeRingOptions;
  showLegend: boolean;
}

function GaugeSeriesItem({
  series,
  chartWidth,
  height,
  format,
  axisLine,
  thresholdMax,
  progressWidth,
  titleFontSize,
  mode,
  ring,
  showLegend,
}: GaugeSeriesItemProps): ReactElement {
  if (Number.isNaN(series.value)) {
    return (
      <Stack width={chartWidth} height={height} justifyContent="center" spacing={1} sx={INVALID_VALUE_SX}>
        <ErrorAlert error={new Error('Invalid numeric value')} />
        {showLegend && series.label && (
          <Typography align="center" variant="body2">
            {series.label}
          </Typography>
        )}
      </Stack>
    );
  }

  return (
    <GaugeChartBase
      width={chartWidth}
      height={height}
      data={series}
      format={format}
      axisLine={axisLine}
      max={thresholdMax}
      valueFontSize={getResponsiveValueFontSize(series.value ?? null, format, chartWidth, height)}
      progressWidth={progressWidth}
      titleFontSize={titleFontSize}
      mode={mode}
      ring={ring}
      showLegend={showLegend}
    />
  );
}

interface GaugeChartStackProps extends Omit<GaugeSeriesItemProps, 'series'> {
  gaugeData: GaugeSeries[];
}

function GaugeChartStack({ gaugeData, ...itemProps }: GaugeChartStackProps): ReactElement {
  const hasMultipleCharts = gaugeData.length > 1;

  return (
    <Stack
      direction="row"
      spacing={hasMultipleCharts ? 2 : 0}
      justifyContent={hasMultipleCharts ? 'left' : 'center'}
      alignItems="center"
      sx={{
        // so scrollbar only shows when necessary
        overflowX: hasMultipleCharts ? 'scroll' : 'auto',
      }}
    >
      {gaugeData.map((series, seriesIndex) => (
        <Box key={`gauge-series-${seriesIndex}`}>
          <GaugeSeriesItem series={series} {...itemProps} />
        </Box>
      ))}
    </Stack>
  );
}

export type GaugeChartPanelProps = PanelProps<GaugeChartOptions, TimeSeriesData>;

export function GaugeChartPanel(props: GaugeChartPanelProps): ReactElement | null {
  const { spec: pluginSpec, contentDimensions, queryResults } = props;
  const { calculation, max, legend, mode = 'classic', ring } = pluginSpec;

  const { thresholds: thresholdsColors } = useChartsTheme();

  /* Legend setting just added to the cue schema
     This line assures that if legend setting doesn't exist (for old gauge setting records),
     The legend shows normally as before. If it exists, then it checks the show property.
  */
  const showLegend = legend?.show ?? true;

  // ensures all default format properties set if undef
  const format = merge({}, DEFAULT_FORMAT, pluginSpec.format);

  const thresholds = pluginSpec.thresholds ?? defaultThresholdInput;
  const gaugeData = useGaugeSeriesData(queryResults, calculation);
  const isConcentricMode = mode === 'ring' && ring?.layout === 'concentric';

  if (!contentDimensions) return null;

  const { thresholdMax, axisLine, chartWidth, progressWidth, titleFontSize } = computeGaugeLayout(
    contentDimensions.width,
    contentDimensions.height,
    gaugeData.length,
    isConcentricMode,
    format,
    max,
    thresholds,
    thresholdsColors,
  );

  // no data message handled inside chart component
  if (!gaugeData.length) {
    return (
      <GaugeChartBase
        width={contentDimensions.width}
        height={contentDimensions.height}
        data={EMPTY_GAUGE_SERIES}
        format={format}
        axisLine={axisLine}
        max={thresholdMax}
        valueFontSize={getResponsiveValueFontSize(null, format, contentDimensions.width, contentDimensions.height)}
        progressWidth={progressWidth}
        titleFontSize={titleFontSize}
        mode={mode}
        ring={ring}
        showLegend={showLegend}
      />
    );
  }

  // Concentric mode: single chart with all series
  if (isConcentricMode) {
    return (
      <GaugeChartBase
        width={contentDimensions.width}
        height={contentDimensions.height}
        data={gaugeData}
        format={format}
        axisLine={axisLine}
        max={thresholdMax}
        valueFontSize={getResponsiveValueFontSize(
          gaugeData[0]?.value ?? null,
          format,
          contentDimensions.width,
          contentDimensions.height,
        )}
        progressWidth={progressWidth}
        titleFontSize={titleFontSize}
        mode={mode}
        ring={ring}
        showLegend={showLegend}
      />
    );
  }

  // Classic or ring+stack mode: horizontal stack of individual charts
  return (
    <GaugeChartStack
      gaugeData={gaugeData}
      chartWidth={chartWidth}
      height={contentDimensions.height}
      format={format}
      axisLine={axisLine}
      thresholdMax={thresholdMax}
      progressWidth={progressWidth}
      titleFontSize={titleFontSize}
      mode={mode}
      ring={ring}
      showLegend={showLegend}
    />
  );
}

export function GaugeChartLoading({ contentDimensions }: GaugeChartPanelProps): React.ReactElement | null {
  if (!contentDimensions) return null;
  return (
    <Skeleton
      sx={{ margin: '0 auto' }}
      variant="circular"
      width={contentDimensions.width > contentDimensions.height ? contentDimensions.height : contentDimensions.width}
      height={contentDimensions.height}
    />
  );
}
