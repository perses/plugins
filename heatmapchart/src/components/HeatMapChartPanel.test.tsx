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

import type { PanelData } from '@perses-dev/plugin-system';
import type { BucketTuple, TimeSeriesData, TimeSeriesHistogramTuple } from '@perses-dev/spec';
import { render } from '@testing-library/react';

import type { HeatMapChartOptions } from '../heat-map-chart-model';
import { HeatMapChart } from './HeatMapChart';
import { HeatMapChartPanel } from './HeatMapChartPanel';

vi.mock('./HeatMapChart', () => ({ HeatMapChart: vi.fn(() => null) }));

const START_S = 1_700_000_000;
const STEP_S = 60;

function histogram(timeS: number, buckets: BucketTuple[]): TimeSeriesHistogramTuple {
  return [timeS, { count: 0, sum: '0', buckets }];
}

function renderPanel(
  histograms: TimeSeriesHistogramTuple[],
  spec: HeatMapChartOptions = {},
  endS = START_S + 2 * STEP_S,
): void {
  const queryResult = {
    definition: { kind: 'TimeSeriesQuery', spec: { plugin: { kind: 'PrometheusTimeSeriesQuery', spec: {} } } },
    data: {
      timeRange: { start: new Date(START_S * 1000), end: new Date(endS * 1000) },
      stepMs: STEP_S * 1000,
      series: [{ name: 'h', values: [], histograms }],
    },
  } as PanelData<TimeSeriesData>;
  render(
    <HeatMapChartPanel
      spec={spec}
      queryResults={[queryResult]}
      contentDimensions={{ width: 500, height: 300 }}
      definition={{ kind: 'Panel', spec: { display: { name: 'p' }, plugin: { kind: 'HeatMapChart', spec: {} } } }}
    />,
  );
}

function lastChartProps(): Parameters<typeof HeatMapChart>[0] {
  return vi.mocked(HeatMapChart).mock.lastCall![0];
}

describe('HeatMapChartPanel', () => {
  beforeEach(() => vi.mocked(HeatMapChart).mockClear());

  it('places samples off the step grid at the nearest timestamp and drops samples outside the time range', () => {
    renderPanel([
      histogram(START_S + STEP_S + 0.0004, [[0, '1', '2', '5']]),
      histogram(START_S + 10 * STEP_S, [[0, '100', '200', '50']]),
    ]);

    const props = lastChartProps();
    expect(props.data).toEqual([{ value: [1, 1, 2, 5], label: '5' }]);
    // The dropped sample does not stretch the Y axis or the color scale.
    expect(props).toMatchObject({ min: 1, max: 2, countMin: 5, countMax: 5 });
  });

  it('keeps a sample between the last step and the end of the time range', () => {
    // A range ending 5s after the last step: the grid ends at START + 2 steps.
    const endS = START_S + 2 * STEP_S + 5;
    renderPanel([histogram(endS, [[0, '1', '2', '5']])], {}, endS);

    expect(lastChartProps().data).toEqual([{ value: [2, 1, 2, 5], label: '5' }]);
  });

  it('ignores open-ended bucket bounds in the Y axis range', () => {
    renderPanel([
      histogram(START_S, [
        [0, '1', '2', '5'],
        [0, '2', '+Inf', '3'],
      ]),
    ]);

    expect(lastChartProps()).toMatchObject({ min: 1, max: 2, countMin: 3, countMax: 5 });
  });

  it.each([
    ['min', { min: -1 }, { min: 1, max: 2 }],
    ['max', { max: 0 }, { min: 1, max: 2 }],
  ])(
    'falls back to the computed bound when the configured %s is not positive on a log scale',
    (_, bounds, expected) => {
      renderPanel([histogram(START_S, [[0, '1', '2', '5']])], { logBase: 10, ...bounds });

      expect(lastChartProps()).toMatchObject(expected);
    },
  );
});
