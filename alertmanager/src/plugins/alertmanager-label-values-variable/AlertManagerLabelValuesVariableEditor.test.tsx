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

import type * as PluginSystemModule from '@perses-dev/plugin-system';
import type { DatasourceSelectProps } from '@perses-dev/plugin-system';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';

import type { AlertManagerLabelValuesVariableOptions } from '../types';
import { AlertManagerLabelValuesVariableEditor } from './AlertManagerLabelValuesVariableEditor';

vi.mock('@perses-dev/plugin-system', async (importOriginal) => {
  const actual = await importOriginal<typeof PluginSystemModule>();
  return {
    ...actual,
    DatasourceSelect: ({ onChange, readOnly }: DatasourceSelectProps): ReactElement => (
      <button
        type="button"
        disabled={readOnly}
        onClick={() => onChange({ kind: 'AlertManagerDatasource', name: 'am-prod' })}
      >
        Select Datasource
      </button>
    ),
  };
});

describe('AlertManagerLabelValuesVariableEditor', () => {
  it('renders fields with default checked alert states', () => {
    const onChange = vi.fn();
    render(<AlertManagerLabelValuesVariableEditor value={{ labelName: 'severity' }} onChange={onChange} />);

    expect(screen.getByRole('textbox', { name: /Label Name/i })).toHaveValue('severity');
    expect(screen.getByRole('checkbox', { name: 'Active' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Silenced' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Inhibited' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Unprocessed' })).toBeChecked();
  });

  it('updates datasource, labelName, and alert state checkboxes', () => {
    const onChange = vi.fn();
    render(<AlertManagerLabelValuesVariableEditor value={{ labelName: '' }} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Select Datasource' }));
    expect(onChange).toHaveBeenLastCalledWith({
      labelName: '',
      datasource: { kind: 'AlertManagerDatasource', name: 'am-prod' },
    });

    fireEvent.change(screen.getByRole('textbox', { name: /Label Name/i }), {
      target: { value: 'namespace' },
    });
    expect(onChange).toHaveBeenLastCalledWith({ labelName: 'namespace' });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Silenced' }));
    expect(onChange).toHaveBeenLastCalledWith({ labelName: '', silenced: false });
  });

  it('adds, edits, and removes filters', () => {
    const onChange = vi.fn();
    const initial: AlertManagerLabelValuesVariableOptions = { labelName: 'namespace' };
    const { rerender } = render(<AlertManagerLabelValuesVariableEditor value={initial} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add Filter' }));
    expect(onChange).toHaveBeenLastCalledWith({ labelName: 'namespace', filters: [''] });

    rerender(
      <AlertManagerLabelValuesVariableEditor value={{ labelName: 'namespace', filters: [''] }} onChange={onChange} />,
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Filter' }), {
      target: { value: 'cluster="$cluster"' },
    });
    expect(onChange).toHaveBeenLastCalledWith({
      labelName: 'namespace',
      filters: ['cluster="$cluster"'],
    });

    rerender(
      <AlertManagerLabelValuesVariableEditor
        value={{ labelName: 'namespace', filters: ['cluster="$cluster"'] }}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter 1' }));
    expect(onChange).toHaveBeenLastCalledWith({
      labelName: 'namespace',
      filters: undefined,
    });
  });

  it('removes a single filter from multiple filters and honors explicit false alert states', () => {
    const onChange = vi.fn();
    render(
      <AlertManagerLabelValuesVariableEditor
        value={{
          labelName: 'service',
          filters: ['region="$region"', 'severity="critical"'],
          active: true,
          silenced: false,
          inhibited: false,
          unprocessed: false,
        }}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole('checkbox', { name: 'Active' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Silenced' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Inhibited' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Unprocessed' })).not.toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Filter 1' })).toHaveValue('region="$region"');
    expect(screen.getByRole('textbox', { name: 'Filter 2' })).toHaveValue('severity="critical"');

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter 1' }));
    expect(onChange).toHaveBeenLastCalledWith({
      labelName: 'service',
      filters: ['severity="critical"'],
      active: true,
      silenced: false,
      inhibited: false,
      unprocessed: false,
    });
  });

  it('disables editing controls in readonly mode', () => {
    const onChange = vi.fn();
    render(
      <AlertManagerLabelValuesVariableEditor
        value={{ labelName: 'severity', filters: ['cluster="prod"'] }}
        onChange={onChange}
        isReadonly
      />,
    );

    expect(screen.getByRole('button', { name: 'Select Datasource' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /Label Name/i })).toHaveAttribute('readonly');
    expect(screen.getByRole('textbox', { name: 'Filter' })).toHaveAttribute('readonly');
    expect(screen.getByRole('checkbox', { name: 'Active' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add Filter' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove filter 1' })).toBeDisabled();
  });
});
