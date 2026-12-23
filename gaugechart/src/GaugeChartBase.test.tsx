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

import { ThemeProvider, createTheme } from '@mui/material/styles';
import { ChartsProvider, testChartsTheme } from '@perses-dev/components';
import { render } from '@testing-library/react';
import { init } from 'echarts/core';

import type { GaugeRingOptions } from './gauge-chart-model';
import type { GaugeSeries } from './GaugeChartBase';
import { GaugeChartBase } from './GaugeChartBase';

vi.mock(import('echarts/core'), async (importOriginal) => {
  const core = await importOriginal();
  return { ...core, init: vi.fn(), use: vi.fn() };
});

beforeAll(() => {
  // Use ECharts' built-in fallback text measurements in jsdom.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterAll(() => {
  vi.restoreAllMocks();
});

const CONCENTRIC_TEST_WIDTH = 300;

interface CenterLabel {
  show: boolean;
  offsetCenter: [number, number];
  width: number;
  lineHeight: number;
  padding: number;
  fontSize: number;
}

interface RingGaugeOption {
  center: [string, string];
  axisLine: { lineStyle: { width: number } };
}

interface StackGaugeOption extends RingGaugeOption {
  data: Array<{ name: string; value: number }>;
  detail: CenterLabel;
  title: CenterLabel;
}

interface ConcentricGaugeOption extends RingGaugeOption {
  data: Array<{ name: string; value: number; detail: CenterLabel; title: CenterLabel }>;
  tooltip: { formatter: (item: { dataIndex: number; name: string }) => string };
}

function renderConcentricGauge(
  height: number,
  data: GaugeSeries[],
  ring: GaugeRingOptions = { thickness: 30, showThresholds: true },
  width = CONCENTRIC_TEST_WIDTH,
): ConcentricGaugeOption {
  return renderRingGauge<ConcentricGaugeOption>(height, data, { ...ring, layout: 'concentric' }, width);
}

function renderRingGauge<T extends RingGaugeOption>(
  height: number,
  data: GaugeSeries | GaugeSeries[],
  ring: GaugeRingOptions,
  width: number,
): T {
  const setOption = vi.fn<(option: { series: [T, ...unknown[]] }) => void>();
  vi.mocked(init).mockReturnValue({
    setOption,
    resize: vi.fn(),
    dispose: vi.fn(),
  } as unknown as ReturnType<typeof init>);

  render(
    <ChartsProvider chartsTheme={testChartsTheme}>
      <GaugeChartBase
        width={width}
        height={height}
        data={data}
        format={{ unit: 'percent' }}
        axisLine={{ lineStyle: { color: [[1, 'green']] } }}
        max={100}
        valueFontSize="24px"
        progressWidth={18}
        titleFontSize={14}
        mode="ring"
        ring={ring}
      />
    </ChartsProvider>,
  );

  const option = setOption.mock.calls[0]?.[0];
  if (!option) throw new Error('Expected a ring gauge option');
  return option.series[0];
}

function expectLabelInsideHollow(label: CenterLabel, hollowRadius: number): void {
  const [x, y] = label.offsetCenter;
  const edgeX = Math.abs(x) + label.width / 2 + label.padding;
  const edgeY = Math.abs(y) + label.lineHeight / 2 + label.padding;
  expect(Math.hypot(edgeX, edgeY)).toBeLessThanOrEqual(hollowRadius);
}

it.each([
  [0, 'green'],
  [70, 'green'],
  [71, 'orange'],
  [90, 'orange'],
  [91, 'red'],
  [120, 'red'],
  [-10, 'green'],
])('preserves the threshold color of the progress arc for %s', (value, color) => {
  const setOption = vi.fn();
  vi.mocked(init).mockReturnValue({
    setOption,
    resize: vi.fn(),
    dispose: vi.fn(),
  } as unknown as ReturnType<typeof init>);

  render(
    <ChartsProvider chartsTheme={testChartsTheme}>
      <GaugeChartBase
        width={500}
        height={300}
        data={{ value, label: 'CPU' }}
        format={{ unit: 'percent' }}
        axisLine={{
          lineStyle: {
            color: [
              [0.7, 'green'],
              [0.9, 'orange'],
              [1, 'red'],
            ],
          },
        }}
        max={100}
        valueFontSize="24px"
        progressWidth={18}
        titleFontSize={14}
      />
    </ChartsProvider>,
  );

  expect(setOption.mock.calls[0]?.[0].series[0].progress.itemStyle.color).toBe(color);
  expect(setOption.mock.calls[0]?.[0].series[0].axisLine.lineStyle.color).toEqual([[1, 'rgba(127,127,127,0.35)']]);
});

describe('ring mode', () => {
  it('renders ring stack mode with default startAngle/endAngle', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={500}
          height={300}
          data={{ value: 50, label: 'CPU' }}
          format={{ unit: 'percent' }}
          axisLine={{
            lineStyle: {
              color: [
                [0.7, 'green'],
                [0.9, 'orange'],
                [1, 'red'],
              ],
            },
          }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    expect(option.series[0].startAngle).toBe(90);
    expect(option.series[0].endAngle).toBe(-270);
    expect(option.series[0].center).toEqual(['50%', '50%']);
    expect(option.series[0].progress.roundCap).toBe(true);
    expect(option.series[0].pointer.show).toBe(false);
    expect(option.series[0].data[0].name).toBe('CPU');
    expect(option.series[0].title.show).toBe(true);
  });

  it('renders ring stack mode with custom startAngle/endAngle', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={500}
          height={300}
          data={{ value: 50, label: 'CPU' }}
          format={{ unit: 'percent' }}
          axisLine={{
            lineStyle: {
              color: [
                [0.7, 'green'],
                [0.9, 'orange'],
                [1, 'red'],
              ],
            },
          }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ startAngle: 200, endAngle: -20 }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    expect(option.series[0].startAngle).toBe(200);
    expect(option.series[0].endAngle).toBe(-20);
  });

  it('shows outer threshold ring when showThresholds is true', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={500}
          height={300}
          data={{ value: 50, label: 'CPU' }}
          format={{ unit: 'percent' }}
          axisLine={{
            lineStyle: {
              color: [
                [0.7, 'green'],
                [0.9, 'orange'],
                [1, 'red'],
              ],
            },
          }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ showThresholds: true }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    expect(option.series.length).toBe(2);
    expect(option.series[1].radius).toBe('100%');
    expect(option.series[1].pointer.show).toBe(false);
  });

  it('renders ring concentric mode with multiple series', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={500}
          height={300}
          data={[
            { value: 25, label: 'CPU' },
            { value: 50, label: 'Memory' },
            { value: 75, label: 'Disk' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{
            lineStyle: {
              color: [
                [0.7, 'green'],
                [0.9, 'orange'],
                [1, 'red'],
              ],
            },
          }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric' }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    expect(option.series[0].progress.overlap).toBe(false);
    expect(option.series[0].data.length).toBe(3);
  });

  it('handles NaN values in concentric mode with error label', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={500}
          height={300}
          data={[
            { value: 25, label: 'CPU' },
            { value: Number.NaN, label: 'Memory' },
            { value: 75, label: 'Disk' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{
            lineStyle: {
              color: [
                [0.7, 'green'],
                [0.9, 'orange'],
                [1, 'red'],
              ],
            },
          }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric' }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    const nanEntry = option.series[0].data[1];
    expect(nanEntry.value).toBe(0);
    expect(nanEntry.detail.show).toBe(true);
    expect(nanEntry.itemStyle.color).toBe('rgba(127,127,127,0.35)');
  });

  it('uses a subtle track color in dark mode for ring stack and concentric modes', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    const darkTheme = createTheme({ palette: { mode: 'dark' } });

    render(
      <ThemeProvider theme={darkTheme}>
        <ChartsProvider chartsTheme={testChartsTheme}>
          <GaugeChartBase
            width={500}
            height={300}
            data={{ value: 50, label: 'CPU' }}
            format={{ unit: 'percent' }}
            axisLine={{ lineStyle: { color: [[1, 'green']] } }}
            max={100}
            valueFontSize="24px"
            progressWidth={18}
            titleFontSize={14}
            mode="ring"
            ring={{ layout: 'stack' }}
          />
          <GaugeChartBase
            width={500}
            height={300}
            data={[
              { value: 50, label: 'CPU' },
              { value: Number.NaN, label: 'Mem' },
            ]}
            format={{ unit: 'percent' }}
            axisLine={{ lineStyle: { color: [[1, 'green']] } }}
            max={100}
            valueFontSize="24px"
            progressWidth={18}
            titleFontSize={14}
            mode="ring"
            ring={{ layout: 'concentric' }}
          />
        </ChartsProvider>
      </ThemeProvider>,
    );

    const stackOption = setOption.mock.calls[0]?.[0];
    expect(stackOption.series[0].axisLine.lineStyle.color).toEqual([[1, 'rgba(255, 255, 255, 0.12)']]);

    const concentricOption = setOption.mock.calls[1]?.[0];
    expect(concentricOption.series[0].axisLine.lineStyle.color).toEqual([[1, 'rgba(255, 255, 255, 0.12)']]);
    expect(concentricOption.series[0].data[1].itemStyle.color).toBe('rgba(255, 255, 255, 0.12)');
  });

  it('spaces concentric center labels based on measured font sizes without overlapping', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={240}
          data={[
            { value: 25, label: 'Series 1' },
            { value: 50, label: 'Series 2' },
            { value: 75, label: 'Series 3' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="clamp(8px, 40px, 64px)"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric' }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    const items = option.series[0].data;
    for (let i = 0; i < 3; i++) {
      const detailY = items[i].detail.offsetCenter[1] as number;
      const titleY = items[i].title.offsetCenter[1] as number;
      const detailSize = items[i].detail.fontSize as number;
      const titleSize = items[i].title.fontSize as number;

      expect(typeof detailY).toBe('number');
      expect(typeof titleY).toBe('number');
      expect(titleY - detailY).toBeGreaterThanOrEqual(Math.round((detailSize + titleSize) / 2));

      if (i > 0) {
        const prevTitleY = items[i - 1].title.offsetCenter[1] as number;
        const prevTitleSize = items[i - 1].title.fontSize as number;
        expect(detailY - prevTitleY).toBeGreaterThanOrEqual(Math.round((detailSize + prevTitleSize) / 2));
      }
    }
  });

  it('reclaims vertical space and hides titles when legend labels are empty', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={240}
          data={{ value: 50, label: '' }}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'stack' }}
        />
        <GaugeChartBase
          width={300}
          height={240}
          data={[
            { value: 25, label: '' },
            { value: 50, label: '' },
            { value: 75, label: '' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="clamp(8px, 40px, 64px)"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric' }}
        />
      </ChartsProvider>,
    );

    const stackOption = setOption.mock.calls[0]?.[0];
    expect(stackOption.series[0].detail.offsetCenter).toEqual([0, 0]);
    expect(stackOption.series[0].title.show).toBe(false);

    const concentricOption = setOption.mock.calls[1]?.[0];
    const items = concentricOption.series[0].data;
    expect(items[0].title.show).toBe(false);
    expect(items[1].title.show).toBe(false);
    expect(items[2].title.show).toBe(false);
    // Detail offsets should be symmetric around 0 when titles are hidden
    expect(items[1].detail.offsetCenter[1]).toBe(0);
    expect(items[0].detail.offsetCenter[1]).toBe(-items[2].detail.offsetCenter[1]);
  });

  it('centers the arc based on startAngle and endAngle', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={300}
          data={{ value: 50, label: 'Top Arc' }}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'stack', startAngle: 180, endAngle: 0 }}
        />
        <GaugeChartBase
          width={300}
          height={300}
          data={[
            { value: 50, label: 'Right Arc 1' },
            { value: 75, label: 'Right Arc 2' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric', startAngle: 90, endAngle: -90 }}
        />
      </ChartsProvider>,
    );

    // Top semicircle (180 -> 0) shifts center Y down (> 50%, < 75% due to label bounds)
    const topArcOption = setOption.mock.calls[0]?.[0];
    expect(topArcOption.series[0].center[0]).toBe('50%');
    const topCenterY = Number.parseFloat(topArcOption.series[0].center[1]);
    expect(topCenterY).toBeGreaterThan(55);
    expect(topCenterY).toBeLessThan(75);

    // Right semicircle (90 -> -90) shifts center X left (< 50%, > 25% due to label bounds)
    const rightArcOption = setOption.mock.calls[1]?.[0];
    expect(rightArcOption.series[0].center[1]).toBe('50%');
    const rightCenterX = Number.parseFloat(rightArcOption.series[0].center[0]);
    expect(rightCenterX).toBeGreaterThan(25);
    expect(rightCenterX).toBeLessThan(45);
  });

  it('applies custom ring thickness in stack and concentric modes', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={300}
          data={{ value: 50, label: 'Stack' }}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'stack', thickness: 12 }}
        />
        <GaugeChartBase
          width={300}
          height={300}
          data={[
            { value: 50, label: 'Concentric 1' },
            { value: 75, label: 'Concentric 2' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric', thickness: 8 }}
        />
      </ChartsProvider>,
    );

    const stackOption = setOption.mock.calls[0]?.[0];
    expect(stackOption.series[0].progress.width).toBe(12);
    expect(stackOption.series[0].axisLine.lineStyle.width).toBe(12);

    const concentricOption = setOption.mock.calls[1]?.[0];
    expect(concentricOption.series[0].axisLine.lineStyle.width).toBe(16);
  });

  it('caps concentric center labels to 4, formats null as null, and keeps outer threshold ring silent', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={300}
          data={[
            { value: 25, label: 'S1' },
            { value: null, label: 'S2' },
            { value: 75, label: 'S3' },
            { value: 90, label: 'S4' },
            { value: 95, label: 'S5' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric', showThresholds: true }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    const items = option.series[0].data;
    expect(items[0].detail.show).toBe(true);
    expect(items[1].detail.show).toBe(true);
    expect(items[1].detail.formatter(0)).toBe('null');
    expect(items[1].itemStyle.color).toBe('rgba(127,127,127,0.35)');
    expect(items[2].detail.show).toBe(true);
    expect(items[3].detail.show).toBe(true);
    expect(items[4].detail.show).toBe(false);
    expect(items[4].title.show).toBe(false);

    // Outer threshold ring is silent and does not emit tooltips
    expect(option.series[1].silent).toBe(true);
    expect(option.series[1].tooltip).toEqual({ show: false });

    // Concentric tooltip formats NaN/null using raw series values instead of normalized 0
    const tooltipFormatter = option.series[0].tooltip.formatter as (params: {
      dataIndex: number;
      name: string;
    }) => string;
    expect(tooltipFormatter({ dataIndex: 1, name: 'S2' })).toBe('S2: null');
    expect(tooltipFormatter({ dataIndex: 0, name: 'S1' })).toBe('S1: 25%');
  });

  it('disables roundCap on progress and axisLine when ring.roundCap is false', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={300}
          data={{ value: 50, label: 'Stack' }}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'stack', roundCap: false }}
        />
        <GaugeChartBase
          width={300}
          height={300}
          data={[
            { value: 50, label: 'Concentric 1' },
            { value: 75, label: 'Concentric 2' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric', roundCap: false }}
        />
      </ChartsProvider>,
    );

    const stackOption = setOption.mock.calls[0]?.[0];
    expect(stackOption.series[0].progress.roundCap).toBe(false);
    expect(stackOption.series[0].axisLine.roundCap).toBe(false);

    const concentricOption = setOption.mock.calls[1]?.[0];
    expect(concentricOption.series[0].progress.roundCap).toBe(false);
    expect(concentricOption.series[0].axisLine.roundCap).toBe(false);
  });

  it('fits a long stack series name and its value inside the threshold gauge hollow', () => {
    const gauge = renderRingGauge<StackGaugeOption>(
      120,
      { value: 25, label: 'Long series name that exceeds the width of the stack ring hollow' },
      { layout: 'stack', thickness: 20, showThresholds: true },
      160,
    );
    // Progress radius is 90% of the 48px drawable radius, less the 20px band.
    const hollowRadius = 23.2;
    expect(gauge.title.show).toBe(true);
    expect(gauge.title.width).toBeLessThan(2 * hollowRadius);
    expect(gauge.detail.show).toBe(true);
    expectLabelInsideHollow(gauge.title, hollowRadius);
    expectLabelInsideHollow(gauge.detail, hollowRadius);
  });

  it('keeps only the centered value when a stack gauge cannot fit both labels', () => {
    const gauge = renderRingGauge<StackGaugeOption>(
      100,
      { value: 25, label: 'Long series name' },
      { layout: 'stack', thickness: 20, showThresholds: true },
      160,
    );

    expect(gauge.title.show).toBe(false);
    expect(gauge.detail.show).toBe(true);
    expect(gauge.detail.offsetCenter).toEqual([0, 0]);
    expect(gauge.detail.fontSize).toBeGreaterThanOrEqual(8);
    expectLabelInsideHollow(gauge.detail, 14.2);
  });

  it('keeps the stack ring when its hollow cannot fit any text', () => {
    const gauge = renderRingGauge<StackGaugeOption>(
      80,
      { value: 25, label: 'CPU' },
      { layout: 'stack', thickness: 20, showThresholds: true },
      160,
    );

    expect(gauge.title.show).toBe(false);
    expect(gauge.detail.show).toBe(false);
    expect(gauge.axisLine.lineStyle.width).toBe(20);
    expect(gauge.data).toEqual([{ name: 'CPU', value: 25 }]);
  });

  it('shrinks value fontSize in narrow stack rings so formatted values with units do not crop', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={140}
          height={160}
          data={{ value: 1234.56, label: 'Throughput' }}
          format={{ unit: 'bytes', decimalPlaces: 2 }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={5000}
          valueFontSize="24px"
          progressWidth={14}
          titleFontSize={10}
          mode="ring"
          ring={{ layout: 'stack', startAngle: 200, endAngle: -20 }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    const detail = option.series[0].detail;
    expect(detail.show).toBe(true);
    expect(detail.fontSize).toBeLessThan(24);
    expect(detail.fontSize).toBeGreaterThanOrEqual(8);
    // The 140px panel leaves a 58px drawable radius, less the 14px band.
    expectLabelInsideHollow(detail, 44);
  });

  it('keeps labels at circle origin and includes label bounds when centering quadrant arcs', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={200}
          height={200}
          data={{ value: 42, label: 'Quarter' }}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="20px"
          progressWidth={14}
          titleFontSize={12}
          mode="ring"
          ring={{ layout: 'stack', startAngle: -180, endAngle: -250 }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    // Labels remain at [0, y] relative to center (inside the hollow, never overlapping the ring)
    expect(option.series[0].detail.offsetCenter[0]).toBe(0);
    expect(option.series[0].title.offsetCenter[0]).toBe(0);
    // Center X shifts right, but less than arc-only (~83.5%) so the label has room on the right
    const centerPctX = Number.parseFloat(option.series[0].center[0]);
    expect(centerPctX).toBeGreaterThan(55);
    expect(centerPctX).toBeLessThan(75);
  });

  it('uses richText tooltip and formats undefined values as N/A in concentric mode', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={300}
          data={[
            { value: 25, label: 'CPU' },
            { value: undefined, label: 'Memory' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={22}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric' }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    expect(option.tooltip).toEqual({ show: true, renderMode: 'richText' });
    expect(option.series[0].axisLine.lineStyle.width).toBe(16);

    const undefinedEntry = option.series[0].data[1];
    expect(undefinedEntry.value).toBe(0);
    expect(undefinedEntry.itemStyle.color).toBe('rgba(127,127,127,0.35)');
    expect(undefinedEntry.detail.formatter(0)).toBe('N/A');
  });

  it.each([
    [10, 16],
    [22, 16],
    [40, 28],
    [48, 34],
  ])(
    'scales and clamps omitted concentric thickness to preserve label space (progressWidth=%s)',
    (progressWidth, expectedBandWidth) => {
      const setOption = vi.fn();
      vi.mocked(init).mockReturnValue({
        setOption,
        resize: vi.fn(),
        dispose: vi.fn(),
      } as unknown as ReturnType<typeof init>);

      render(
        <ChartsProvider chartsTheme={testChartsTheme}>
          <GaugeChartBase
            width={300}
            height={300}
            data={[
              { value: 25, label: 'CPU' },
              { value: 50, label: 'Memory' },
            ]}
            format={{ unit: 'percent' }}
            axisLine={{ lineStyle: { color: [[1, 'green']] } }}
            max={100}
            valueFontSize="24px"
            progressWidth={progressWidth}
            titleFontSize={14}
            mode="ring"
            ring={{ layout: 'concentric' }}
          />
        </ChartsProvider>,
      );

      const option = setOption.mock.calls[0]?.[0];
      expect(option.series[0].axisLine.lineStyle.width).toBe(expectedBandWidth);
      expect(option.series[0].progress.width).toBeUndefined();
    },
  );

  it('accounts for long titles when centering side-facing arcs in stack and concentric modes', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    const longLabel = 'Very Long Datasource Series Label Beyond Sixteen Chars';

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={300}
          data={{ value: 50, label: 'Short' }}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'stack', startAngle: 90, endAngle: -90 }}
        />
        <GaugeChartBase
          width={300}
          height={300}
          data={{ value: 50, label: longLabel }}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'stack', startAngle: 90, endAngle: -90 }}
        />
        <GaugeChartBase
          width={300}
          height={300}
          data={[
            { value: 50, label: 'Short' },
            { value: 75, label: 'Short 2' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric', startAngle: 90, endAngle: -90 }}
        />
        <GaugeChartBase
          width={300}
          height={300}
          data={[
            { value: 50, label: longLabel },
            { value: 75, label: 'Short 2' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric', startAngle: 90, endAngle: -90 }}
        />
      </ChartsProvider>,
    );

    const shortStackX = Number.parseFloat(setOption.mock.calls[0]?.[0].series[0].center[0]);
    const longStackX = Number.parseFloat(setOption.mock.calls[1]?.[0].series[0].center[0]);
    expect(longStackX).toBeGreaterThan(shortStackX);

    const shortConcentricX = Number.parseFloat(setOption.mock.calls[2]?.[0].series[0].center[0]);
    const longConcentricX = Number.parseFloat(setOption.mock.calls[3]?.[0].series[0].center[0]);
    expect(longConcentricX).toBeGreaterThan(shortConcentricX);
  });

  it('falls back to default angles when resolved startAngle and endAngle are equal', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={300}
          data={{ value: 50, label: 'Equal' }}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'stack', endAngle: 90 }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    expect(option.series[0].startAngle).toBe(90);
    expect(option.series[0].endAngle).toBe(-270);
  });

  it('uses threshold progressColor for stack-mode detail label', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={300}
          data={{ value: 85, label: 'CPU' }}
          format={{ unit: 'percent' }}
          axisLine={{
            lineStyle: {
              color: [
                [0.7, 'green'],
                [0.9, 'orange'],
                [1, 'red'],
              ],
            },
          }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'stack' }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    expect(option.series[0].detail.color).toBe('orange');
  });

  it('caps concentric band width at 45% of chart radius', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={300}
          data={[
            { value: 25, label: 'S1' },
            { value: 50, label: 'S2' },
            { value: 75, label: 'S3' },
            { value: 90, label: 'S4' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric', thickness: 30 }}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    // ECharts removes the theme's 12px padding from each side, so the drawable radius is 138px.
    // 4 * 30 = 120, capped at round(138 * 0.45) = 62.
    expect(option.series[0].axisLine.lineStyle.width).toBe(62);
  });

  it.each([
    [45, 0],
    [100, 1],
    [160, 2],
    [300, 4],
  ])('fits center labels inside thick concentric rings at %spx panel height', (height, visibleCount) => {
    const data = [
      { value: 25, label: 'S1' },
      { value: 50, label: 'S2' },
      { value: 75, label: 'S3' },
      { value: 90, label: 'S4' },
    ];
    const gauge = renderConcentricGauge(height, data);
    // The threshold ring uses the outer 10% of the padded drawable radius.
    const drawableRadius =
      (Math.min(CONCENTRIC_TEST_WIDTH, height) - 2 * testChartsTheme.container.padding.default) / 2;
    const hollowRadius = drawableRadius * 0.9 - gauge.axisLine.lineStyle.width;

    expect(gauge.data.map(({ name, value }) => ({ name, value }))).toEqual(
      data.map(({ label, value }) => ({ name: label, value })),
    );
    expect(gauge.data.filter(({ detail }) => detail.show)).toHaveLength(visibleCount);
    for (const [index, item] of gauge.data.entries()) {
      const visible = index < visibleCount;
      expect(item.detail.show).toBe(visible);
      expect(item.title.show).toBe(visible);
      if (visible) {
        expect(item.detail.fontSize).toBeGreaterThanOrEqual(8);
        expect(item.title.fontSize).toBeGreaterThanOrEqual(8);
        expectLabelInsideHollow(item.detail, hollowRadius);
        expectLabelInsideHollow(item.title, hollowRadius);
      }
    }
    expect(gauge.tooltip.formatter({ dataIndex: 3, name: 'S4' })).toBe('S4: 90%');
  });

  it('truncates a long title to the available chord without shortening the tooltip name', () => {
    const label = 'A very long series name that will not fit inside the concentric gauge hollow';
    const height = 100;
    const gauge = renderConcentricGauge(height, [{ value: 25, label }]);
    const hollowRadius =
      ((height - 2 * testChartsTheme.container.padding.default) / 2) * 0.9 - gauge.axisLine.lineStyle.width;
    const [item] = gauge.data;
    if (!item) throw new Error('Expected a concentric gauge item');

    expect(item.title).toMatchObject({ show: true, overflow: 'truncate' });
    expect(item.title.width).toBeLessThan(hollowRadius * 2);
    expectLabelInsideHollow(item.title, hollowRadius);
    expect(gauge.tooltip.formatter({ dataIndex: 0, name: label })).toBe(`${label}: 25%`);
  });

  it('keeps a wide title on screen when centering a thin concentric semicircle', () => {
    const size = 1000;
    const drawableSize = size - 2 * testChartsTheme.container.padding.default;
    const gauge = renderConcentricGauge(
      size,
      [{ value: 25, label: 'Long series name '.repeat(20) }],
      { startAngle: 90, endAngle: -90, thickness: 1 },
      size,
    );
    const [item] = gauge.data;
    if (!item) throw new Error('Expected a concentric gauge item');

    expect(item.title.show).toBe(true);
    const centerX = (Number.parseFloat(gauge.center[0]) / 100) * drawableSize;
    expect(centerX - item.title.width / 2).toBeGreaterThanOrEqual(0);
  });

  it('hides center titles when showLegend is false while preserving concentric tooltip names', () => {
    const setOption = vi.fn();
    vi.mocked(init).mockReturnValue({
      setOption,
      resize: vi.fn(),
      dispose: vi.fn(),
    } as unknown as ReturnType<typeof init>);

    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <GaugeChartBase
          width={300}
          height={300}
          data={[
            { value: 25, label: 'CPU' },
            { value: 50, label: 'Memory' },
          ]}
          format={{ unit: 'percent' }}
          axisLine={{ lineStyle: { color: [[1, 'green']] } }}
          max={100}
          valueFontSize="24px"
          progressWidth={18}
          titleFontSize={14}
          mode="ring"
          ring={{ layout: 'concentric' }}
          showLegend={false}
        />
      </ChartsProvider>,
    );

    const option = setOption.mock.calls[0]?.[0];
    expect(option.series[0].data[0].title.show).toBe(false);
    expect(option.series[0].data[1].title.show).toBe(false);
    const tooltipFormatter = option.series[0].tooltip.formatter as (params: {
      dataIndex: number;
      name: string;
    }) => string;
    expect(tooltipFormatter({ dataIndex: 0, name: 'CPU' })).toBe('CPU: 25%');
    expect(tooltipFormatter({ dataIndex: 1, name: 'Memory' })).toBe('Memory: 50%');
  });
});
