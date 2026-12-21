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

import { ChartsProvider, testChartsTheme } from '@perses-dev/components';
import type { TimeSeries } from '@perses-dev/spec';
import { render, screen } from '@testing-library/react';

import type { GaugeChartOptions } from './gauge-chart-model';
import type { GaugeChartBaseProps, GaugeSeries } from './GaugeChartBase';
import type { GaugeChartPanelProps } from './GaugeChartPanel';
import { GaugeChartPanel } from './GaugeChartPanel';

const { gaugeChartBaseSpy } = vi.hoisted(() => ({
  gaugeChartBaseSpy: vi.fn<(props: GaugeChartBaseProps) => void>(),
}));

vi.mock('./GaugeChartBase', () => ({
  GaugeChartBase: (props: GaugeChartBaseProps): null => {
    gaugeChartBaseSpy(props);
    return null;
  },
}));

function createPanelProps(
  values: number[],
  format: GaugeChartOptions['format'],
  mode?: GaugeChartOptions['mode'],
  ring?: GaugeChartOptions['ring'],
): GaugeChartPanelProps {
  return {
    contentDimensions: { width: 500, height: 300 },
    spec: { calculation: 'last-number', format, mode, ring },
    queryResults: [
      {
        definition: { kind: 'TimeSeriesQuery', spec: { plugin: { kind: 'TestQuery', spec: {} } } },
        data: {
          timeRange: { start: new Date(0), end: new Date(1000) },
          stepMs: 1000,
          series: values.map((value, index): TimeSeries => ({
            name: `series-${index}`,
            formattedName: `Series ${index}`,
            values: [[1000, value]],
          })),
        },
      },
    ],
  };
}

function renderPanel(
  values: number[],
  format: GaugeChartOptions['format'] = { unit: 'percent-decimal' },
  mode?: GaugeChartOptions['mode'],
  ring?: GaugeChartOptions['ring'],
): void {
  const props = createPanelProps(values, format, mode, ring);
  render(
    <ChartsProvider chartsTheme={testChartsTheme}>
      <GaugeChartPanel {...props} />
    </ChartsProvider>,
  );
}

describe('GaugeChartPanel', () => {
  beforeEach(() => {
    gaugeChartBaseSpy.mockClear();
  });

  it.each(['percent-decimal', 'datetime-iso'] as const)('shows an error before formatting NaN with %s', (unit) => {
    renderPanel([Number.NaN], { unit });

    expect(screen.getByRole('alert')).toHaveTextContent('Invalid numeric value');
    expect(gaugeChartBaseSpy).not.toHaveBeenCalled();
  });

  it('only replaces the NaN gauge while preserving valid values, including zero', () => {
    renderPanel([0.5, Number.NaN, 0]);

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid numeric value');
    expect(gaugeChartBaseSpy.mock.calls.map(([props]) => (props.data as GaugeSeries).value)).toEqual([0.5, 0]);
  });

  describe('ring mode - stack layout', () => {
    it('renders single series in ring stack mode', () => {
      renderPanel([0.5], { unit: 'percent-decimal' }, 'ring', { layout: 'stack' });

      expect(gaugeChartBaseSpy).toHaveBeenCalledOnce();
      const props = gaugeChartBaseSpy.mock.calls[0]?.[0];
      expect(props?.mode).toBe('ring');
      expect(props?.ring?.layout).toBe('stack');
      expect(props?.data).toEqual({ value: 0.5, label: 'Series 0' });
    });

    it('shows error alert for NaN in ring stack mode', () => {
      renderPanel([0.5, Number.NaN], { unit: 'percent-decimal' }, 'ring', { layout: 'stack' });

      expect(screen.getByRole('alert')).toHaveTextContent('Invalid numeric value');
      expect(gaugeChartBaseSpy.mock.calls.map(([props]) => (props.data as GaugeSeries).value)).toEqual([0.5]);
    });
  });

  describe('ring mode - concentric layout', () => {
    it('renders all series in concentric mode as single chart', () => {
      renderPanel([0.25, 0.5, 0.75], { unit: 'percent-decimal' }, 'ring', { layout: 'concentric' });

      expect(gaugeChartBaseSpy).toHaveBeenCalledOnce();
      const props = gaugeChartBaseSpy.mock.calls[0]?.[0];
      expect(props?.mode).toBe('ring');
      expect(props?.ring?.layout).toBe('concentric');
      {
        const data = props?.data as unknown;
        expect(Array.isArray(data)).toBe(true);
        const seriesData = data as GaugeSeries[];
        expect(seriesData.length).toBe(3);
        expect(seriesData.map((d) => d.value)).toEqual([0.25, 0.5, 0.75]);
      }
    });

    it('handles NaN in concentric mode without blocking valid rings', () => {
      renderPanel([0.25, Number.NaN, 0.75], { unit: 'percent-decimal' }, 'ring', { layout: 'concentric' });

      expect(gaugeChartBaseSpy).toHaveBeenCalledOnce();
      const props = gaugeChartBaseSpy.mock.calls[0]?.[0];
      {
        const data = props?.data as unknown;
        expect(Array.isArray(data)).toBe(true);
        const seriesData = data as GaugeSeries[];
        expect(seriesData.length).toBe(3);
        expect(seriesData.map((d) => d.value)).toEqual([0.25, Number.NaN, 0.75]);
      }
      // No error alert should be shown
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('does not crash when gaugeData[0] is NaN with datetime-iso format in concentric mode', () => {
      renderPanel([Number.NaN, 1000], { unit: 'datetime-iso' }, 'ring', { layout: 'concentric' });

      expect(gaugeChartBaseSpy).toHaveBeenCalledOnce();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('passes ring options through in concentric mode', () => {
      renderPanel([0.5], { unit: 'percent-decimal' }, 'ring', {
        layout: 'concentric',
        showThresholds: true,
        startAngle: 200,
        endAngle: -20,
      });

      expect(gaugeChartBaseSpy).toHaveBeenCalledOnce();
      const props = gaugeChartBaseSpy.mock.calls[0]?.[0];
      expect(props?.ring?.showThresholds).toBe(true);
      expect(props?.ring?.startAngle).toBe(200);
      expect(props?.ring?.endAngle).toBe(-20);
    });
  });

  describe('classic mode', () => {
    it('renders with classic mode (default)', () => {
      renderPanel([0.5]);

      expect(gaugeChartBaseSpy).toHaveBeenCalledOnce();
      const props = gaugeChartBaseSpy.mock.calls[0]?.[0];
      expect(props?.mode).toBe('classic');
    });

    it('renders multiple series in classic mode as stack', () => {
      renderPanel([0.5, 0.75]);

      expect(gaugeChartBaseSpy.mock.calls.length).toBe(2);
      expect(gaugeChartBaseSpy.mock.calls.map(([props]) => props?.mode)).toEqual(['classic', 'classic']);
    });
  });
});
