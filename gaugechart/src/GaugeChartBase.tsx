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

import { useTheme } from '@mui/material';
import type { FormatOptions } from '@perses-dev/components';
import { EChart, formatValue, useChartsTheme } from '@perses-dev/components';
import type { GaugeSeriesOption } from 'echarts/charts';
import { GaugeChart as EChartsGaugeChart } from 'echarts/charts';
import { GridComponent, TitleComponent, TooltipComponent } from 'echarts/components';
import type { EChartsCoreOption } from 'echarts/core';
import { use as registerECharts } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { useMemo } from 'react';
import type { ReactElement } from 'react';

import { getConcentricLabelLayout } from './concentric-label-layout';
import type { GaugeChartMode, GaugeRingOptions } from './gauge-chart-model';
import { DEFAULT_RING_START_ANGLE, DEFAULT_RING_END_ANGLE } from './gauge-chart-model';

registerECharts([EChartsGaugeChart, GridComponent, TitleComponent, TooltipComponent, CanvasRenderer]);

// adjusts when to show pointer icon
const GAUGE_SMALL_BREAKPOINT = 170;
const CONCENTRIC_PROGRESS_WIDTH_MULTIPLIER = 0.35;
const MIN_CONCENTRIC_PROGRESS_WIDTH = 8;
const MAX_CONCENTRIC_PROGRESS_WIDTH = 17;
const MAX_CONCENTRIC_CENTER_LABELS = 4;

function getResponsiveConcentricProgressWidth(progressWidth: number): number {
  const scaledWidth = Math.round(progressWidth * CONCENTRIC_PROGRESS_WIDTH_MULTIPLIER);
  return Math.max(MIN_CONCENTRIC_PROGRESS_WIDTH, Math.min(MAX_CONCENTRIC_PROGRESS_WIDTH, scaledWidth));
}

function parseFontSizePx(fontSize: string | number, fallback = 16): number {
  if (typeof fontSize === 'number') {
    return Number.isFinite(fontSize) ? fontSize : fallback;
  }
  const clampMatch = fontSize.match(/clamp\(\s*([\d.]+)px\s*,\s*([\d.]+)px\s*,\s*([\d.]+)px\s*\)/i);
  if (clampMatch) {
    const min = Number(clampMatch[1]);
    const val = Number(clampMatch[2]);
    const max = Number(clampMatch[3]);
    if (Number.isFinite(min) && Number.isFinite(val) && Number.isFinite(max)) {
      return Math.min(max, Math.max(min, val));
    }
  }
  const parsed = Number.parseFloat(fontSize);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getArcCenter(
  startAngle: number,
  endAngle: number,
  width: number,
  height: number,
  labelHalfWidthPx: number,
  labelHalfHeightPx: number,
): [string, string] {
  if (width <= 0 || height <= 0 || !Number.isFinite(startAngle) || !Number.isFinite(endAngle)) {
    return ['50%', '50%'];
  }

  let sweep = startAngle - endAngle;
  if (Math.abs(sweep) >= 360) {
    return ['50%', '50%'];
  }

  if (sweep < 0) {
    sweep = ((sweep % 360) + 360) % 360;
  }

  if (sweep === 0) {
    return ['50%', '50%'];
  }

  const angles = [startAngle, endAngle];
  for (const cardinal of [0, 90, 180, 270]) {
    const delta = (((startAngle - cardinal) % 360) + 360) % 360;
    if (delta <= sweep) {
      angles.push(cardinal);
    }
  }

  const radiusPx = Math.min(width, height) / 2;
  const normHalfW = labelHalfWidthPx / radiusPx;
  const normHalfH = labelHalfHeightPx / radiusPx;

  let minX = -normHalfW;
  let maxX = normHalfW;
  let minY = -normHalfH;
  let maxY = normHalfH;

  for (const deg of angles) {
    const rad = (deg * Math.PI) / 180;
    const x = Math.cos(rad);
    const y = -Math.sin(rad);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const pctX = Math.round(((width / 2 - cx * radiusPx) / width) * 10000) / 100;
  const pctY = Math.round(((height / 2 - cy * radiusPx) / height) * 10000) / 100;

  return [`${pctX}%`, `${pctY}%`];
}

export type GaugeChartValue = number | null | undefined;

export type GaugeSeries = {
  value: GaugeChartValue;
  label: string;
};

function formatConcentricValue(value: GaugeChartValue, format: FormatOptions): string {
  if (value === undefined) return 'N/A';
  if (value === null) return 'null';
  if (Number.isNaN(value)) return 'Invalid numeric value';
  return formatValue(value, format) ?? 'N/A';
}

export interface GaugeChartBaseProps {
  width: number;
  height: number;
  data: GaugeSeries | GaugeSeries[];
  format: FormatOptions;
  axisLine: GaugeSeriesOption['axisLine'];
  max?: number;
  valueFontSize: string;
  progressWidth: number;
  titleFontSize: number;
  mode?: GaugeChartMode;
  ring?: GaugeRingOptions;
  showLegend?: boolean;
}

function generateRingModeOption(
  seriesArray: GaugeSeries[],
  ring: GaugeRingOptions | undefined,
  width: number,
  height: number,
  format: FormatOptions,
  axisLine: GaugeSeriesOption['axisLine'],
  max: number | undefined,
  valueFontSize: string,
  progressWidth: number,
  titleFontSize: number,
  chartsTheme: ReturnType<typeof useChartsTheme>,
  trackColor: string,
  errorColor: string,
  showLegend: boolean,
): EChartsCoreOption {
  const resolvedStartAngle = ring?.startAngle ?? DEFAULT_RING_START_ANGLE;
  const resolvedEndAngle = ring?.endAngle ?? DEFAULT_RING_END_ANGLE;
  const anglesEqual = resolvedStartAngle === resolvedEndAngle;
  const startAngle = anglesEqual ? DEFAULT_RING_START_ANGLE : resolvedStartAngle;
  const endAngle = anglesEqual ? DEFAULT_RING_END_ANGLE : resolvedEndAngle;
  const showThresholds = ring?.showThresholds ?? false;
  const layout = ring?.layout ?? 'stack';
  const roundCap = ring?.roundCap ?? true;
  const effectiveProgressWidth =
    ring?.thickness ?? (layout === 'concentric' ? getResponsiveConcentricProgressWidth(progressWidth) : progressWidth);

  if (layout === 'stack') {
    if (seriesArray.length !== 1) {
      return chartsTheme.noDataOption;
    }

    const data = seriesArray[0];
    if (!data || data.value === undefined) return chartsTheme.noDataOption;

    const colorStops = axisLine?.lineStyle?.color ?? [];
    const fraction = ((data.value ?? 0) as number) / (max ?? 100);
    const progressColor = colorStops.find(([stop]) => fraction <= stop)?.[1] ?? colorStops.at(-1)?.[1];

    const baseGaugeConfig = {
      type: 'gauge' as const,
      startAngle,
      endAngle,
      min: 0,
      max,
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { show: false },
    };

    type StackDetailFormatter = (value: number) => string;
    const detailFormatter: StackDetailFormatter =
      data.value === null ? (): string => 'null' : (value: number): string => formatValue(value, format) ?? 'N/A';

    const formattedText = data.value === null ? 'null' : (formatValue(data.value as number, format) ?? 'N/A');
    const outerDiameter = Math.min(width, height) * (showThresholds ? 0.9 : 1);
    const innerDiameter = Math.max(24, outerDiameter - effectiveProgressWidth * 2 - 12);
    const maxFittingFontPx = Math.max(8, Math.floor(innerDiameter / (Math.max(formattedText.length, 1) * 0.65)));
    const stackValuePx = Math.min(parseFontSizePx(valueFontSize, 16), maxFittingFontPx);
    const hasTitle = showLegend && Boolean(data.label);
    const stackTitleOffsetY = Math.max(12, Math.round(stackValuePx * 0.65 + 4));
    const valueHalfW = (formattedText.length * stackValuePx * 0.65) / 2;
    const titleHalfW = hasTitle ? Math.min(data.label.length * titleFontSize * 0.6, width * 0.8) / 2 : 0;
    const labelHalfW = Math.max(valueHalfW, titleHalfW);
    const labelHalfH = hasTitle
      ? Math.round(stackValuePx * 0.5 + stackTitleOffsetY + titleFontSize * 0.5) / 2
      : stackValuePx * 0.6;
    // Stack label bounds are estimates; keep their contribution below the full arc radius.
    const stackLabelLimit = (Math.min(width, height) / 2) * 0.95;
    const stackCenter = getArcCenter(
      startAngle,
      endAngle,
      width,
      height,
      Math.min(stackLabelLimit, labelHalfW),
      Math.min(stackLabelLimit, labelHalfH),
    );

    const series: GaugeSeriesOption[] = [
      {
        ...baseGaugeConfig,
        center: stackCenter,
        radius: showThresholds ? '90%' : '100%',
        silent: true,
        progress: {
          show: true,
          width: effectiveProgressWidth,
          roundCap,
          itemStyle: {
            color: progressColor,
          },
        },
        axisLine: {
          roundCap,
          lineStyle: {
            color: [[1, trackColor]],
            width: effectiveProgressWidth,
          },
        },
        pointer: { show: false },
        data: [{ value: (data.value ?? 0) as number, name: data.label }],
        detail: {
          show: true,
          offsetCenter: [0, hasTitle ? -Math.round(titleFontSize * 0.6) : 0],
          color: progressColor ?? 'inherit',
          fontSize: stackValuePx,
          formatter: detailFormatter,
        },
        title: {
          show: hasTitle,
          offsetCenter: [0, stackTitleOffsetY],
          color: chartsTheme.echartsTheme.textStyle?.color ?? 'inherit',
          fontSize: titleFontSize,
          width: width * 0.8,
          overflow: 'truncate',
        },
      },
    ];

    if (showThresholds) {
      series.push({
        ...baseGaugeConfig,
        center: stackCenter,
        radius: '100%',
        silent: true,
        tooltip: { show: false },
        pointer: { show: false },
        data: [{ value: (data.value ?? 0) as number }],
        axisLine,
        detail: { show: false },
        title: { show: false },
      });
    }

    return {
      title: { show: false },
      tooltip: { show: false },
      series,
    };
  }

  if (seriesArray.every((s) => s.value === undefined)) {
    return chartsTheme.noDataOption;
  }

  const colorStops = axisLine?.lineStyle?.color ?? [];
  const baseGaugeConfig = {
    type: 'gauge' as const,
    startAngle,
    endAngle,
    min: 0,
    max,
    axisTick: { show: false },
    splitLine: { show: false },
    axisLabel: { show: false },
  };

  const containerPadding = chartsTheme.container.padding.default;
  const drawableWidth = Math.max(1, width - containerPadding * 2);
  const drawableHeight = Math.max(1, height - containerPadding * 2);
  const outerRadiusFactor = showThresholds ? 0.9 : 1;
  const outerRadiusPx = (Math.min(drawableWidth, drawableHeight) / 2) * outerRadiusFactor;
  const maxConcentricBandWidth = Math.max(1, Math.round(outerRadiusPx * 0.45));
  const concentricBandWidth = Math.min(effectiveProgressWidth * seriesArray.length, maxConcentricBandWidth);
  const labelLayout = getConcentricLabelLayout(
    seriesArray.slice(0, MAX_CONCENTRIC_CENTER_LABELS).map(({ label, value }) => ({
      detail: formatConcentricValue(value, format),
      title: showLegend ? label : undefined,
    })),
    outerRadiusPx - concentricBandWidth,
    parseFontSizePx(valueFontSize, 16),
    Math.max(10, titleFontSize - 2),
    chartsTheme.echartsTheme.textStyle?.fontFamily ?? 'sans-serif',
  );
  const concentricCenter = getArcCenter(
    startAngle,
    endAngle,
    drawableWidth,
    drawableHeight,
    labelLayout.halfWidth,
    labelLayout.halfHeight,
  );

  const series: GaugeSeriesOption[] = [
    {
      ...baseGaugeConfig,
      center: concentricCenter,
      radius: showThresholds ? '90%' : '100%',
      progress: {
        show: true,
        overlap: false,
        roundCap,
        itemStyle: {
          borderRadius: 0,
        },
      },
      axisLine: {
        roundCap,
        lineStyle: {
          color: [[1, trackColor]],
          width: concentricBandWidth,
        },
      },
      pointer: { show: false },
      tooltip: {
        show: true,
        formatter: (params: unknown): string => {
          const item = params as { dataIndex?: number; name?: string };
          const rawSeries = item.dataIndex !== undefined ? seriesArray[item.dataIndex] : undefined;
          const label = rawSeries?.label || item.name || '';
          const valueText = formatConcentricValue(rawSeries?.value, format);
          return label ? `${label}: ${valueText}` : valueText;
        },
      },
      data: seriesArray.map((item, index) => {
        const itemValueNum = (item.value ?? 0) as number;
        const fraction = itemValueNum / (max ?? 100);
        const itemColor = colorStops.find(([stop]) => fraction <= stop)?.[1] ?? colorStops.at(-1)?.[1];
        const isNaN = Number.isNaN(item.value);
        const isNull = item.value === null;
        const isUndefined = item.value === undefined;

        const labels = labelLayout.items[index];

        return {
          value: isNaN || isNull || isUndefined ? 0 : itemValueNum,
          name: item.label,
          itemStyle: {
            color: isNaN || isNull || isUndefined ? trackColor : itemColor,
          },
          detail: labels
            ? {
                ...labels.detail,
                show: true,
                color: isNaN ? errorColor : 'inherit',
                formatter: (): string => formatConcentricValue(item.value, format),
              }
            : { show: false },
          title: labels?.title
            ? {
                ...labels.title,
                show: true,
                color: chartsTheme.echartsTheme.textStyle?.color ?? 'inherit',
              }
            : { show: false },
        };
      }),
    },
  ];

  if (showThresholds) {
    series.push({
      ...baseGaugeConfig,
      center: concentricCenter,
      radius: '100%',
      silent: true,
      tooltip: { show: false },
      pointer: { show: false },
      data: seriesArray.map((item) => {
        const itemValueNum = item.value === undefined || Number.isNaN(item.value) ? 0 : ((item.value ?? 0) as number);
        return {
          value: itemValueNum,
          name: item.label,
          itemStyle: {
            color: colorStops.find(([stop]) => itemValueNum / (max ?? 100) <= stop)?.[1] ?? colorStops.at(-1)?.[1],
          },
        };
      }),
      axisLine,
      detail: { show: false },
      title: { show: false },
    });
  }

  return {
    title: { show: false },
    tooltip: { show: true, renderMode: 'richText' },
    series,
  };
}

export function GaugeChartBase(props: GaugeChartBaseProps): ReactElement {
  const {
    width,
    height,
    data,
    format,
    axisLine,
    max,
    valueFontSize,
    progressWidth,
    titleFontSize,
    mode = 'classic',
    ring,
    showLegend = true,
  } = props;
  const chartsTheme = useChartsTheme();
  const theme = useTheme();
  const trackColor = theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : 'rgba(127,127,127,0.35)';
  const errorColor = theme.palette.error.main;

  const isSingleSeries = !Array.isArray(data);

  const option: EChartsCoreOption = useMemo(() => {
    if (mode === 'ring') {
      const seriesArray = isSingleSeries ? [data] : data;
      return generateRingModeOption(
        seriesArray,
        ring,
        width,
        height,
        format,
        axisLine,
        max,
        valueFontSize,
        progressWidth,
        titleFontSize,
        chartsTheme,
        trackColor,
        errorColor,
        showLegend,
      );
    }

    if (!isSingleSeries || (data as GaugeSeries).value === undefined) return chartsTheme.noDataOption;
    const singleData = data as GaugeSeries;

    // ECharts 6 resolves progress 'auto' against the inner track's grey axis line.
    // Use the outer scale's threshold color explicitly to preserve the gauge fill.
    const colorStops = axisLine?.lineStyle?.color ?? [];
    const fraction = ((singleData.value ?? 0) as number) / (max ?? 100);
    const progressColor = colorStops.find(([stop]) => fraction <= stop)?.[1] ?? colorStops.at(-1)?.[1];

    // Base configuration shared by both series (= progress & scale)
    const baseGaugeConfig = {
      type: 'gauge' as const,
      center: ['50%', '65%'] as [string, string],
      startAngle: 200,
      endAngle: -20,
      min: 0,
      max: max,
      axisTick: {
        show: false,
      },
      splitLine: {
        show: false,
      },
      axisLabel: {
        show: false,
      },
      data: [
        {
          value: singleData.value,
        },
      ],
    };

    type DetailFormatter = (value: number) => string;

    const detailFormatter: DetailFormatter =
      singleData.value === null ? (): string => 'null' : (value: number): string => formatValue(value, format) ?? 'N/A';

    return {
      title: {
        show: false,
      },
      tooltip: {
        show: false,
      },
      series: [
        // Inner gauge (progress)
        {
          ...baseGaugeConfig,
          radius: '90%',
          silent: true,
          progress: {
            show: true,
            width: progressWidth,
            itemStyle: {
              color: progressColor,
            },
          },
          axisLine: {
            lineStyle: {
              color: [[1, trackColor]],
              width: progressWidth,
            },
          },
          pointer: {
            show: false,
          },
          anchor: {
            show: false,
          },
          title: {
            show: false,
          },
          detail: {
            show: false,
          },
        },
        // Outer gauge (scale & display)
        {
          ...baseGaugeConfig,
          radius: '100%',
          pointer: {
            show: true,
            // pointer hidden for small panels, path taken from ex: https://echarts.apache.org/examples/en/editor.html?c=gauge-grade
            icon: width > GAUGE_SMALL_BREAKPOINT ? 'path://M12.8,0.7l12,40.1H0.7L12.8,0.7z' : 'none',
            length: 10,
            width: 5,
            offsetCenter: [0, '-49%'],
            itemStyle: {
              color: 'auto',
            },
          },
          axisLine: axisLine,
          // `detail` is the text displayed in the middle
          detail: {
            show: true,
            width: '60%',
            borderRadius: 8,
            offsetCenter: [0, '-9%'],
            color: 'inherit', // allows value color to match active threshold color
            fontSize: valueFontSize,
            formatter: detailFormatter,
          },
          data: [
            {
              value: singleData.value,
              name: singleData.label,
              // TODO: new UX for series names, create separate React component or reuse ListLegendItem
              // https://echarts.apache.org/en/option.html#series-gauge.data.title
              title: {
                show: showLegend,
                color: chartsTheme.echartsTheme.textStyle?.color ?? 'inherit', // series name font color
                offsetCenter: [0, '55%'],
                overflow: 'truncate',
                fontSize: titleFontSize,
                width: width * 0.8,
              },
            },
          ],
        },
      ],
    };
  }, [
    format,
    valueFontSize,
    chartsTheme,
    progressWidth,
    max,
    axisLine,
    width,
    titleFontSize,
    mode,
    ring,
    isSingleSeries,
    data,
    height,
    trackColor,
    errorColor,
    showLegend,
  ]);

  return (
    <EChart
      style={{
        width: width,
        height: height,
      }}
      sx={{
        padding: `${chartsTheme.container.padding.default}px`,
      }}
      option={option}
      theme={chartsTheme.echartsTheme}
    />
  );
}
