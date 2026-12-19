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

import { getFormattedMultipleYAxes } from '@perses-dev/components';
import type { LegacyTimeSeries } from '@perses-dev/components';
import type { TimeScale } from '@perses-dev/spec';

import type { TimeSeriesChartVisualOptions, TimeSeriesChartYAxisOptions } from '../time-series-chart-model';
import type { ExemplarChartData } from './data-transform';
import {
  EXEMPLAR_SERIES_ID_PREFIX,
  EXEMPLAR_SYMBOL_SIZE,
  centeredZeroExtent,
  convertPercentThreshold,
  convertPanelYAxis,
  getExemplarSeries,
  getTimeSeries,
  getYAxisBounds,
  roundDown,
  roundUp,
} from './data-transform';

const MAX_VALUE = 120;
const MOCK_ECHART_TIME_SERIES_DATA: LegacyTimeSeries[] = [
  {
    data: [10, 30, 80, 50],
  },
  {
    data: [20, MAX_VALUE, 17, 30],
  },
];

describe('getExemplarSeries', () => {
  const exemplarData: ExemplarChartData = {
    seriesId: 'chart1http_requests_total0',
    seriesName: 'http_requests_total',
    color: '#5f6caf',
    seriesLabels: { __name__: 'http_requests_total', job: 'demo' },
    yAxisIndex: 0,
    exemplars: [
      { labels: { trace_id: 'abc-123' }, value: 42, timestamp: 1700000000000 },
      { labels: { trace_id: 'def-456' }, value: 7, timestamp: 1700000150000 },
    ],
  };

  it('should render a diamond scatter series prefixed with the exemplar series id', () => {
    const series = getExemplarSeries(exemplarData);
    expect(series.type).toEqual('scatter');
    expect(series.id).toEqual(`${EXEMPLAR_SERIES_ID_PREFIX}${exemplarData.seriesId}`);
    expect(series.symbol).toEqual('diamond');
    expect(series.symbolSize).toEqual(EXEMPLAR_SYMBOL_SIZE);
    expect(series.color).toEqual('#5f6caf');
  });

  it('should embed exemplar metadata in each data item so the dialog can be populated on click', () => {
    const series = getExemplarSeries(exemplarData);
    const data = series.data as Array<{ value: [number, number]; exemplar: unknown; seriesLabels: unknown }>;
    expect(data).toHaveLength(2);
    expect(data[0]?.value).toEqual([1700000000000, 42]);
    expect(data[0]?.exemplar).toEqual(exemplarData.exemplars[0]);
    expect(data[0]?.seriesLabels).toEqual(exemplarData.seriesLabels);
  });

  it('should negate plotted Y values while keeping original exemplar values when negativeY is enabled', () => {
    const series = getExemplarSeries({ ...exemplarData, negativeY: true });
    const data = series.data as Array<{ value: [number, number]; exemplar: unknown }>;
    expect(data[0]?.value).toEqual([1700000000000, -42]);
    expect(data[1]?.value).toEqual([1700000150000, -7]);
    // The embedded exemplar keeps the original (positive) value for the metadata tooltip.
    expect(data[0]?.exemplar).toEqual(exemplarData.exemplars[0]);
    expect(data[1]?.exemplar).toEqual(exemplarData.exemplars[1]);
  });
});

describe('convertPercentThreshold', () => {
  it('should return 25 if percent threshold is 25 and max is 100', () => {
    const value = convertPercentThreshold(25, MOCK_ECHART_TIME_SERIES_DATA, 100);
    expect(value).toEqual(25);
  });

  it('should return 60 if percent threshold is 50, max is 100, and min is 20', () => {
    const value = convertPercentThreshold(50, MOCK_ECHART_TIME_SERIES_DATA, 100, 20);
    expect(value).toEqual(60);
  });

  it('should return 50% of the max value in time series data if max is undefined', () => {
    const value = convertPercentThreshold(50, MOCK_ECHART_TIME_SERIES_DATA);
    expect(value).toEqual(0.5 * MAX_VALUE);
  });

  it('should use absolute values when finding the max so negated series (negativeY) still resolve correctly', () => {
    // Simulates a series that was negated for display (querySettings.negativeY = true)
    const negatedSeries: LegacyTimeSeries[] = [{ data: [-10, -30, -80, -50] }, { data: [-20, -MAX_VALUE, -17, -30] }];
    const value = convertPercentThreshold(50, negatedSeries);
    expect(value).toEqual(0.5 * MAX_VALUE);
  });
});

describe('getYAxisBounds', () => {
  it('should keep the min and max of a linear scale', () => {
    expect(getYAxisBounds({ min: -5, max: 0 })).toEqual({ min: -5, max: 0 });
    expect(getYAxisBounds({})).toEqual({ min: undefined, max: undefined });
  });

  it('should keep the positive min and max of a log scale', () => {
    expect(getYAxisBounds({ min: 0.1, max: 1000, logBase: 10 })).toEqual({ min: 0.1, max: 1000 });
  });

  it('should ignore the non-positive min and max of a log scale', () => {
    expect(getYAxisBounds({ min: 0, max: 1000, logBase: 10 })).toEqual({ min: undefined, max: 1000 });
    expect(getYAxisBounds({ min: -10, max: 0, logBase: 2 })).toEqual({ min: undefined, max: undefined });
  });
});

describe('convertPanelYAxis', () => {
  it('should convert a Perses yAxis spec to the ECharts equivalent', () => {
    const persesAxis: TimeSeriesChartYAxisOptions = {
      show: true,
      label: 'Axis Label',
      format: {
        unit: 'percent-decimal',
        decimalPlaces: 0,
      },
      min: 0.1,
      max: 1,
    };
    const echartsAxis = convertPanelYAxis(persesAxis);
    // Axis label is handled outside of echarts since it is built with a custom React component.
    expect(echartsAxis).toEqual({
      show: true,
      max: 1,
      min: 0.1,
    });
  });
  it('should convert a Perses yAxis spec of type log to the ECharts equivalent', () => {
    const persesAxis: TimeSeriesChartYAxisOptions = {
      show: true,
      label: 'Axis Label',
      format: {
        unit: 'percent-decimal',
        decimalPlaces: 0,
      },
      min: 0.1,
      max: 1,
      logBase: 2,
    };
    const actualAxisLog2 = convertPanelYAxis(persesAxis);
    // Axis label is handled outside of echarts since it is built with a custom React component.
    expect(actualAxisLog2).toEqual({
      show: true,
      max: 1,
      min: 0.1,
      type: 'log',
      logBase: 2,
    });
    persesAxis.logBase = 10;
    const actualAxisLog10 = convertPanelYAxis(persesAxis);
    // Axis label is handled outside of echarts since it is built with a custom React component.
    expect(actualAxisLog10).toEqual({
      show: true,
      max: 1,
      min: 0.1,
      type: 'log',
      logBase: 10,
    });
  });

  it('should compute the bounds of a log scale from the data when they are not positive', () => {
    expect(convertPanelYAxis({ show: true, min: 0, max: 100, logBase: 10 })).toEqual({
      show: true,
      min: undefined,
      max: 100,
      type: 'log',
      logBase: 10,
    });
    expect(convertPanelYAxis({ show: true, min: -5, max: 0, logBase: 2 })).toEqual({
      show: true,
      min: undefined,
      max: undefined,
      type: 'log',
      logBase: 2,
    });
  });

  it('centers a linear axis on zero using a padded nice half-range', () => {
    const echartsAxis = convertPanelYAxis({ show: true, axisCenteredZero: true });
    expect(typeof echartsAxis.min).toBe('function');
    expect(typeof echartsAxis.max).toBe('function');
    const min = echartsAxis.min as (value: { min: number; max: number }) => number;
    const max = echartsAxis.max as (value: { min: number; max: number }) => number;
    // 7 * 1.2 = 8.4, already on the tenth step.
    expect(min({ min: -2, max: 7 })).toBe(-8.4);
    expect(max({ min: -2, max: 7 })).toBe(8.4);
    // 6.99 * 1.2 = 8.388, rounded up to 8.4.
    expect(max({ min: -6.99, max: 2 })).toBe(8.4);
    expect(min({ min: -6.99, max: 2 })).toBe(-8.4);
  });

  it('keeps an explicit min or a log scale instead of centering zero', () => {
    const explicit = convertPanelYAxis({ show: true, axisCenteredZero: true, min: -1, max: 4 });
    expect(explicit.min).toBe(-1);
    expect(explicit.max).toBe(4);
    const logAxis = convertPanelYAxis({ show: true, axisCenteredZero: true, logBase: 10 });
    expect(logAxis).toMatchObject({ type: 'log', logBase: 10, min: undefined });
  });

  it('keeps an explicit minimum and leaves the maximum open', () => {
    const axis = convertPanelYAxis({ show: true, axisCenteredZero: true, min: -1 });
    expect(axis.min).toBe(-1);
    expect(axis.max).toBeUndefined();
  });

  it('keeps an explicit maximum and computes the minimum from the data', () => {
    const axis = convertPanelYAxis({ show: true, axisCenteredZero: true, max: 4 });
    expect(axis.max).toBe(4);
    const min = axis.min as (value: { min: number; max: number }) => number;
    // 10 * 0.8 = 8, which is the ordinary padded minimum, not a centered bound.
    expect(min({ min: 10, max: 40 })).toBe(8);
  });

  it('centers the stacked extent and does not sum the series itself', () => {
    const scale: TimeScale = { startMs: 0, endMs: 60_000, stepMs: 1000, rangeMs: 60_000 };
    const visual: TimeSeriesChartVisualOptions = { display: 'line', stack: 'all' };
    const lower = getTimeSeries('lower', 0, 'lower', visual, scale, '#000000', undefined, 0);
    const upper = getTimeSeries('upper', 1, 'upper', visual, scale, '#111111', undefined, 0);
    expect(lower.stack).toBe('all');
    expect(upper.stack).toBe('all');
    expect(lower).not.toHaveProperty('data');

    // ECharts reports the stacked total. 2 + 5 = 7, and 7 * 1.2 = 8.4.
    const axis = convertPanelYAxis({ show: true, axisCenteredZero: true });
    const min = axis.min as (value: { min: number; max: number }) => number;
    const max = axis.max as (value: { min: number; max: number }) => number;
    expect(min({ min: 0, max: 7 })).toBe(-8.4);
    expect(max({ min: 0, max: 7 })).toBe(8.4);
  });

  it('centers the primary axis and leaves an extra axis on its own scale', () => {
    const scale: TimeScale = { startMs: 0, endMs: 60_000, stepMs: 1000, rangeMs: 60_000 };
    const primary = convertPanelYAxis({ show: true, axisCenteredZero: true });
    const axes = getFormattedMultipleYAxes(primary, { unit: 'bytes' }, [{ unit: 'percent' }]);
    expect(axes).toHaveLength(2);

    expect(axes[0]?.position).toBe('left');
    const min = axes[0]?.min as (value: { min: number; max: number }) => number;
    const max = axes[0]?.max as (value: { min: number; max: number }) => number;
    expect(min({ min: -2, max: 7 })).toBe(-8.4);
    expect(max({ min: -2, max: 7 })).toBe(8.4);

    expect(axes[1]?.position).toBe('right');
    expect(axes[1]?.min).toBeUndefined();
    expect(axes[1]?.max).toBeUndefined();
    const rightSeries = getTimeSeries('rate', 1, 'rate', { display: 'line' }, scale, '#222222', undefined, 1);
    expect(rightSeries.yAxisIndex).toBe(1);
  });
});

describe('centeredZeroExtent', () => {
  it('uses the larger absolute side for positive-only and negative-only data', () => {
    expect(centeredZeroExtent({ min: 1, max: 5 })).toBe(6);
    expect(centeredZeroExtent({ min: -5, max: -1 })).toBe(6);
  });

  it('returns 1 when the extent is zero or not finite', () => {
    expect(centeredZeroExtent({ min: 0, max: 0 })).toBe(1);
    expect(centeredZeroExtent({ min: Number.NaN, max: Number.NaN })).toBe(1);
    expect(centeredZeroExtent({ min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY })).toBe(1);
  });

  it('keeps a finite half-range when the padding overflows', () => {
    expect(centeredZeroExtent({ min: -Number.MAX_VALUE, max: Number.MAX_VALUE })).toBe(Number.MAX_VALUE);
  });
});

const ROUND_DOWN_TESTS = [
  {
    value: -400305,
    expected: -500000,
  },
  {
    value: -633,
    expected: -700,
  },
  {
    value: -5.99,
    expected: -6,
  },
  {
    value: -0.123,
    expected: -0.2,
  },
  {
    value: -0.000543,
    expected: -0.0006,
  },
  {
    value: 0.000543,
    expected: 0.0005,
  },
  {
    value: 0.123,
    expected: 0.1,
  },
  {
    value: 5.99,
    expected: 5,
  },
  {
    value: 633,
    expected: 600,
  },
  {
    value: 400305,
    expected: 400000,
  },
];

describe('roundDown', () => {
  it.each(ROUND_DOWN_TESTS)('returns $expected when the input is $value', ({ value, expected }) => {
    expect(roundDown(value)).toEqual(expected);
  });
});

const ROUND_UP_TESTS = [
  { value: 1000, expected: 1000 },
  { value: 1001, expected: 1100 },
  { value: 101, expected: 110 },
  { value: 6.99, expected: 7 },
  { value: 0.07, expected: 0.07 },
  { value: 8.4, expected: 8.4 },
  { value: 675, expected: 680 },
  { value: 0.567, expected: 0.57 },
  { value: Number.MIN_VALUE, expected: Number.MIN_VALUE },
  { value: Number.MAX_VALUE, expected: Number.MAX_VALUE },
  { value: Number.NaN, expected: 0 },
  { value: Number.POSITIVE_INFINITY, expected: 0 },
];

describe('roundUp', () => {
  it.each(ROUND_UP_TESTS)('returns $expected when the input is $value', ({ value, expected }) => {
    expect(roundUp(value)).toEqual(expected);
  });
});

describe('getTimeSeries stack behavior', () => {
  const TIME_SCALE: TimeScale = { startMs: 0, endMs: 60_000, stepMs: 1000, rangeMs: 60_000 };

  // 6 combinations of (global visual.stack) x (per-query stack override) -> whether
  // the resulting series should have stack === 'all'. Run for both line and bar display.
  const STACK_CASES: Array<{
    label: string;
    globalStack: 'all' | undefined;
    querySettingsStack: boolean | undefined;
    expectStacked: boolean;
  }> = [
    {
      label: 'global=none + query=unset → not stacked',
      globalStack: undefined,
      querySettingsStack: undefined,
      expectStacked: false,
    },
    {
      label: 'global=none + query=true  → stacked',
      globalStack: undefined,
      querySettingsStack: true,
      expectStacked: true,
    },
    {
      label: 'global=none + query=false → not stacked',
      globalStack: undefined,
      querySettingsStack: false,
      expectStacked: false,
    },
    {
      label: 'global=all  + query=unset → stacked',
      globalStack: 'all',
      querySettingsStack: undefined,
      expectStacked: true,
    },
    { label: 'global=all  + query=true  → stacked', globalStack: 'all', querySettingsStack: true, expectStacked: true },
    {
      label: 'global=all  + query=false → not stacked',
      globalStack: 'all',
      querySettingsStack: false,
      expectStacked: false,
    },
  ];

  describe.each(['line', 'bar'] as const)('display: %s', (display) => {
    it.each(STACK_CASES)('$label', ({ globalStack, querySettingsStack, expectStacked }) => {
      const visual: TimeSeriesChartVisualOptions = { display, stack: globalStack };
      const series = getTimeSeries('series-id', 0, 'series', visual, TIME_SCALE, '#000000', {
        stack: querySettingsStack,
      });

      expect(series.type).toEqual(display);
      expect(series.stack).toEqual(expectStacked ? 'all' : undefined);
    });
  });
});

describe('area style', () => {
  const scale: TimeScale = { startMs: 0, endMs: 60_000, stepMs: 1000, rangeMs: 60_000 };

  it('omits areaStyle when the resolved opacity is 0', () => {
    const series = getTimeSeries('id', 0, 'name', { areaOpacity: 0 }, scale, '#000000');
    expect(series).not.toHaveProperty('areaStyle');
    expect(series).toHaveProperty('emphasis.disabled', false);
  });

  it('keeps areaStyle when the visual or query opacity is positive', () => {
    const fromVisual = getTimeSeries('id', 0, 'name', { areaOpacity: 0.3 }, scale, '#000000');
    const fromQuery = getTimeSeries('id', 0, 'name', { areaOpacity: 0 }, scale, '#000000', { areaOpacity: 0.5 });

    expect(fromVisual).toHaveProperty('areaStyle.opacity', 0.3);
    expect(fromVisual).toHaveProperty('emphasis.disabled', true);
    expect(fromQuery).toHaveProperty('areaStyle.opacity', 0.5);
  });

  it('lets a query opacity of 0 override a positive visual opacity', () => {
    const series = getTimeSeries('id', 0, 'name', { areaOpacity: 0.3 }, scale, '#000000', { areaOpacity: 0 });
    expect(series).not.toHaveProperty('areaStyle');
  });
});

describe('automatic point markers', () => {
  const scale: TimeScale = { startMs: 0, endMs: 60_000, stepMs: 1000, rangeMs: 60_000 };

  it.each([
    [70, 'auto', true],
    [71, 'auto', false],
    [1000, 'always', true],
  ] as const)('renders markers for %i visible series with showPoints=%s: %s', (count, showPoints, expected) => {
    const series = getTimeSeries('id', 0, 'name', { showPoints }, scale, '#000000', undefined, undefined, count);
    expect(series).toHaveProperty('showSymbol', expected);
  });
});
