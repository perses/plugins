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
import type * as Components from '@perses-dev/components';
import { render } from '@testing-library/react';

import { StatusHistoryChartBase } from './StatusHistoryChartBase';

const { eChartSpy } = vi.hoisted(() => ({ eChartSpy: vi.fn() }));

vi.mock('@perses-dev/components', async (importOriginal) => {
  const components = await importOriginal<typeof Components>();
  return {
    ...components,
    EChart: (props: unknown): null => {
      eChartSpy(props);
      return null;
    },
  };
});

interface EChartProps {
  option: {
    yAxis: { axisLabel: { interval: number; overflow?: string; width?: number } };
  };
}

describe('StatusHistoryChartBase', () => {
  it('truncates long series names on the y axis to a third of the chart width', () => {
    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <StatusHistoryChartBase
          width={600}
          height={300}
          data={[{ value: [0, 0, 1] }]}
          xAxisCategories={[1700000000000]}
          yAxisCategories={['prometheus_http_requests_total{app="prometheus",code="200",handler="/api/v1/query"}']}
        />
      </ChartsProvider>,
    );

    const props = eChartSpy.mock.lastCall?.[0] as EChartProps;
    expect(props.option.yAxis.axisLabel).toEqual({ interval: 0, overflow: 'truncate', width: 200 });
  });
});
