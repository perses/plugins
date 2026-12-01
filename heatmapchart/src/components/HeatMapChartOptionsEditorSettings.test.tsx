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
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React, { act } from 'react';

import type { HeatMapChartOptions } from '../heat-map-chart-model';
import { DEFAULT_FORMAT } from '../heat-map-chart-model';
import { HeatMapChartOptionsEditorSettings } from './HeatMapChartOptionsEditorSettings';

describe('HeatMapChartOptionsEditorSettings', () => {
  const renderHeatMapChartOptionsEditorSettings = (value: HeatMapChartOptions, onChange = vi.fn()): void => {
    render(
      <ChartsProvider chartsTheme={testChartsTheme}>
        <HeatMapChartOptionsEditorSettings value={value} onChange={onChange} />
      </ChartsProvider>,
    );
  };

  it('can modify visual map', async () => {
    let showVisualMap: boolean | undefined = false;
    const onChange = vi.fn((e) => {
      showVisualMap = e.showVisualMap;
    });
    renderHeatMapChartOptionsEditorSettings(
      {
        yAxisFormat: DEFAULT_FORMAT,
        countFormat: DEFAULT_FORMAT,
        showVisualMap: false,
      },
      onChange,
    );
    const showVisualMapSwitch = await screen.findByRole('checkbox', { name: /Show Visual Map/ });
    expect(showVisualMapSwitch).toBeInTheDocument();
    act(() => {
      fireEvent.click(showVisualMapSwitch);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(showVisualMap).toBe(true);
  });

  it('can modify y-axis log base', async () => {
    const onChange = vi.fn();
    renderHeatMapChartOptionsEditorSettings(
      {
        yAxisFormat: DEFAULT_FORMAT,
        countFormat: DEFAULT_FORMAT,
      },
      onChange,
    );
    const logBaseSelector = screen.getByRole('combobox', { name: 'Log Base' });
    userEvent.click(logBaseSelector);
    const log10Option = screen.getByRole('option', {
      name: '10',
    });
    userEvent.click(log10Option);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        logBase: 10,
      }),
    );
  });

  it('selects the None log base option when no log base is set', () => {
    renderHeatMapChartOptionsEditorSettings({ yAxisFormat: DEFAULT_FORMAT, countFormat: DEFAULT_FORMAT });
    userEvent.click(screen.getByRole('combobox', { name: 'Log Base' }));
    expect(screen.getByRole('option', { name: 'None' })).toHaveAttribute('aria-selected', 'true');
  });

  it('can clear y-axis log base to none', async () => {
    const onChange = vi.fn();
    renderHeatMapChartOptionsEditorSettings(
      {
        yAxisFormat: DEFAULT_FORMAT,
        countFormat: DEFAULT_FORMAT,
        logBase: 10,
      },
      onChange,
    );
    const logBaseSelector = screen.getByRole('combobox', { name: 'Log Base' });
    userEvent.click(logBaseSelector);
    const noneOption = screen.getByRole('option', {
      name: 'None',
    });
    userEvent.click(noneOption);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        logBase: undefined,
      }),
    );
  });
});
