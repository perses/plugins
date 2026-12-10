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
import { render, screen, fireEvent, within } from '@testing-library/react';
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
  it('seeds a default name row when the Color mode is set to series', async () => {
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
            seriesColors: [{ matcher: { type: 'name', value: '' }, colorValue: expect.any(String) }],
          }),
        ],
      }),
    );
  });

  it('renders a name matcher with a regex toggle', () => {
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ matcher: { type: 'name', value: 'p99' }, colorValue: '#abcdef' }],
        },
      ]),
    );

    expect(screen.getByRole('combobox', { name: /Match by/ })).toHaveTextContent('Name');
    expect(screen.getByLabelText('match name as regular expression')).toBeInTheDocument();
  });

  it.each(['(', '(a)\\1', 'a(?=b)'])('shows an error for invalid or unsupported RE2 syntax: %s', (pattern) => {
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ matcher: { type: 'name', value: pattern, regex: true }, colorValue: '#abcdef' }],
        },
      ]),
    );

    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Invalid or unsupported RE2 expression')).toBeInTheDocument();
  });

  it('does not validate exact names as regex expressions', () => {
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ matcher: { type: 'name', value: '(', regex: false }, colorValue: '#abcdef' }],
        },
      ]),
    );

    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByText('Invalid or unsupported RE2 expression')).not.toBeInTheDocument();
  });

  it('switches a row to a label matcher', async () => {
    const onChange = vi.fn();
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ matcher: { type: 'name', value: 'p99' }, colorValue: '#abcdef' }],
        },
      ]),
      onChange,
    );

    await userEvent.click(screen.getByRole('combobox', { name: /Match by/ }));
    await userEvent.click(screen.getByRole('option', { name: 'Label' }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        querySettings: [
          expect.objectContaining({
            seriesColors: [{ matcher: { type: 'label', name: '', value: '' }, colorValue: '#abcdef' }],
          }),
        ],
      }),
    );
  });

  it('edits a label matcher name and value', () => {
    const onChange = vi.fn();
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ matcher: { type: 'label', name: '', value: '' }, colorValue: '#abcdef' }],
        },
      ]),
      onChange,
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Label' }), { target: { value: 'le' } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        querySettings: [
          expect.objectContaining({
            seriesColors: [{ matcher: { type: 'label', name: 'le', value: '' }, colorValue: '#abcdef' }],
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
            { matcher: { type: 'name', value: 'p50' }, colorValue: '#111111' },
            { matcher: { type: 'name', value: 'p99' }, colorValue: '#222222' },
          ],
        },
      ]),
      onChange,
    );

    await userEvent.click(screen.getByLabelText('delete series color 1'));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        querySettings: [
          expect.objectContaining({
            seriesColors: [{ matcher: { type: 'name', value: 'p99' }, colorValue: '#222222' }],
          }),
        ],
      }),
    );
  });

  it('adds a second series color row with the Add Series Color button', async () => {
    const onChange = vi.fn();
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ matcher: { type: 'name', value: 'p99' }, colorValue: '#abcdef' }],
        },
      ]),
      onChange,
    );

    await userEvent.click(screen.getByRole('button', { name: /Add Series Color/ }));

    const call = onChange.mock.calls.at(-1)?.[0] as TimeSeriesChartOptions;
    expect(call.querySettings?.[0]?.seriesColors).toHaveLength(2);
  });

  it('clears series colors when the Color section is removed', async () => {
    const onChange = vi.fn();
    renderEditor(
      withQuerySettings([
        {
          queryIndex: 0,
          colorMode: 'series',
          seriesColors: [{ matcher: { type: 'name', value: 'p99' }, colorValue: '#abcdef' }],
        },
      ]),
      onChange,
    );

    const section = screen.getByText('Color').closest('div') as HTMLElement;
    await userEvent.click(within(section).getByLabelText('Remove Color'));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        querySettings: [expect.not.objectContaining({ seriesColors: expect.anything() })],
      }),
    );
  });
});
