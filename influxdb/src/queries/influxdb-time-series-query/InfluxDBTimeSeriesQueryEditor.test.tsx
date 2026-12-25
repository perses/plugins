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

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';

import { InfluxDBTimeSeriesQueryEditor } from './InfluxDBTimeSeriesQueryEditor';

const mocks = vi.hoisted(() => ({ version: 'v3' }));

vi.mock('@perses-dev/plugin-system', () => ({
  DatasourceSelect: (): null => null,
  useDatasourceClient: (): unknown => ({ data: { version: mocks.version } }),
  useDatasourceSelectValueToSelector: (value: unknown): unknown => value,
}));

function renderEditor(isReadonly = false): ReturnType<typeof vi.fn> {
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <InfluxDBTimeSeriesQueryEditor value={{ query: '' }} onChange={onChange} isReadonly={isReadonly} />
    </QueryClientProvider>,
  );
  return onChange;
}

describe('InfluxDBTimeSeriesQueryEditor', () => {
  it('hands on a typed text once the field is left or with Ctrl+Enter', () => {
    const onChange = renderEditor();
    const query = screen.getByRole('textbox', { name: 'Query' });
    fireEvent.change(query, { target: { value: 'SELECT 1' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(query);
    expect(onChange).toHaveBeenCalledWith({ query: 'SELECT 1' });
    fireEvent.change(query, { target: { value: 'SELECT 2' } });
    fireEvent.keyDown(query, { key: 'Enter', ctrlKey: true });
    expect(onChange).toHaveBeenLastCalledWith({ query: 'SELECT 2' });
  });

  it('does not keep a minimum step which is not a positive number in the field', () => {
    const onChange = renderEditor();
    const minStep = screen.getByRole('spinbutton', { name: 'Min Step (seconds)' });
    fireEvent.change(minStep, { target: { value: '-5' } });
    fireEvent.blur(minStep);
    expect(onChange).not.toHaveBeenCalled();
    expect((minStep as HTMLInputElement).value).toBe('');
    fireEvent.change(minStep, { target: { value: '30' } });
    fireEvent.blur(minStep);
    expect(onChange).toHaveBeenLastCalledWith({ query: '', minStep: 30 });
  });

  it('turns comma separated names into the value and label columns', () => {
    const onChange = renderEditor();
    const values = screen.getByRole('textbox', { name: 'Value Columns' });
    fireEvent.change(values, { target: { value: ' usage ,, idle ' } });
    fireEvent.blur(values);
    expect(onChange).toHaveBeenLastCalledWith({ query: '', valueColumns: ['usage', 'idle'] });
    expect((values as HTMLInputElement).value).toBe('usage, idle');

    const labels = screen.getByRole('textbox', { name: 'Label Columns' });
    fireEvent.change(labels, { target: { value: 'host' } });
    fireEvent.keyDown(labels, { key: 'Enter', ctrlKey: true });
    expect(onChange).toHaveBeenLastCalledWith({ query: '', labelColumns: ['host'] });
  });

  it('shows and clears the saved columns', () => {
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <InfluxDBTimeSeriesQueryEditor
          value={{ query: '', valueColumns: ['a', 'b'] }}
          onChange={onChange}
          isReadonly={false}
        />
      </QueryClientProvider>,
    );
    const values = screen.getByRole('textbox', { name: 'Value Columns' });
    expect((values as HTMLInputElement).value).toBe('a, b');
    fireEvent.change(values, { target: { value: '  ' } });
    fireEvent.blur(values);
    expect(onChange).toHaveBeenCalledWith({ query: '', valueColumns: undefined });
  });

  it('cannot be changed in read-only mode', () => {
    renderEditor(true);
    const inputs = [...screen.getAllByRole('textbox'), ...screen.getAllByRole('spinbutton')];
    expect(inputs.filter((input) => !input.hasAttribute('readonly'))).toEqual([]);
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Query Language' }));
    expect(screen.queryByRole('option')).toBeNull();
  });

  it.each([
    ['v1', 'SELECT mean("value")'],
    ['v3', 'SELECT time, host, value'],
  ])('shows an example in the default language of a %s datasource', (version, example) => {
    mocks.version = version;
    renderEditor();
    const query = screen.getByRole('textbox', { name: 'Query' });
    expect(query.getAttribute('placeholder')).toContain(example);
  });

  it('names the server Flux works with', () => {
    renderEditor();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Query Language' }));
    expect(screen.getByRole('option', { name: 'Flux (InfluxDB 2.x)' })).toBeDefined();
  });
});
