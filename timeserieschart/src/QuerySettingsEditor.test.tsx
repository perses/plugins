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
import type * as PluginSystemModule from '@perses-dev/plugin-system';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { QuerySettingsEditor } from './QuerySettingsEditor';
import type { TimeSeriesChartOptions } from './time-series-chart-model';

vi.mock('@perses-dev/plugin-system', async (importOriginal) => ({
  ...(await importOriginal<typeof PluginSystemModule>()),
  useDataQueriesContext: (): { queryDefinitions: unknown[] } => ({
    queryDefinitions: [
      { kind: 'TimeSeriesQuery', spec: {} },
      { kind: 'TimeSeriesQuery', spec: {} },
    ],
  }),
}));

function renderEditor(value: TimeSeriesChartOptions, onChange = vi.fn()): void {
  render(
    <ChartsProvider chartsTheme={testChartsTheme}>
      <QuerySettingsEditor value={value} onChange={onChange} />
    </ChartsProvider>,
  );
}

const withQuerySettings = (querySettings: TimeSeriesChartOptions['querySettings']): TimeSeriesChartOptions => ({
  querySettings,
});

describe('QuerySettingsEditor series colors', () => {
  it('seeds a default regex override when the Color mode is set to series', async () => {
    const onChange = vi.fn();
    renderEditor(withQuerySettings([{ queryIndex: 0, colorMode: 'fixed', colorValue: '#abcdef' }]), onChange);

    await userEvent.click(screen.getByText('Fixed'));
    await userEvent.click(screen.getByRole('option', { name: 'Per series' }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        querySettings: [
          expect.objectContaining({
            queryIndex: 0,
            colorMode: 'series',
            colorValue: undefined,
            seriesColors: [{ regex: '', color: '#555' }],
          }),
        ],
      }),
    );
  });

  it('renders the shared regex-only editor', () => {
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ regex: '^p99$', color: '#abcdef' }],
        },
      ]),
    );

    expect(screen.getByRole('textbox', { name: 'Regex' })).toHaveValue('^p99$');
    expect(screen.queryByRole('combobox', { name: /Match by/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('match name as regular expression')).not.toBeInTheDocument();
  });

  it('edits a regex while preserving the color and other query settings', () => {
    const onChange = vi.fn();
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          lineStyle: 'dashed',
          seriesColors: [{ regex: 'p99', color: '#abcdef' }],
        },
      ]),
      onChange,
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Regex' }), { target: { value: '^p9\\d$' } });

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        querySettings: [
          expect.objectContaining({
            queryIndex: 0,
            lineStyle: 'dashed',
            seriesColors: [{ regex: '^p9\\d$', color: '#abcdef' }],
          }),
        ],
      }),
    );
  });

  it('edits a color using the shared picker', async () => {
    const onChange = vi.fn();
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ regex: 'p99', color: '#abcdef' }],
        },
      ]),
      onChange,
    );

    await userEvent.click(screen.getByRole('button', { name: 'change p99 color' }));
    await userEvent.click(screen.getByRole('button', { name: 'change color to #d32f2f' }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        querySettings: [
          expect.objectContaining({
            seriesColors: [{ regex: 'p99', color: '#d32f2f' }],
          }),
        ],
      }),
    );
  });

  it('deletes a series color row', async () => {
    const onChange = vi.fn();
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [
            { regex: 'p50', color: '#111111' },
            { regex: 'p99', color: '#222222' },
          ],
        },
      ]),
      onChange,
    );

    await userEvent.click(screen.getByRole('button', { name: 'delete color override n°1' }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        querySettings: [
          expect.objectContaining({
            seriesColors: [{ regex: 'p99', color: '#222222' }],
          }),
        ],
      }),
    );
  });

  it('appends a regex override using the shared add button', async () => {
    const onChange = vi.fn();
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ regex: 'p99', color: '#abcdef' }],
        },
      ]),
      onChange,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Add Color Override' }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        querySettings: [
          expect.objectContaining({
            seriesColors: [
              { regex: 'p99', color: '#abcdef' },
              { regex: '', color: '#555' },
            ],
          }),
        ],
      }),
    );
  });

  it('clears series colors when the Color section is removed', async () => {
    const onChange = vi.fn();
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ regex: 'p99', color: '#abcdef' }],
        },
      ]),
      onChange,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Remove Color' }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        querySettings: [expect.not.objectContaining({ seriesColors: expect.anything() })],
      }),
    );
  });
});
