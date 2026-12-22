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

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { TimeSeriesTableOptions } from '../model';
import { DEFAULT_FORMAT } from '../model';
import { TimeSeriesTableSettingsEditor } from './TimeSeriesTableSettingsEditor';

function renderEditor(value: TimeSeriesTableOptions, onChange = vi.fn()): void {
  render(<TimeSeriesTableSettingsEditor value={value} onChange={onChange} />);
}

describe('TimeSeriesTableSettingsEditor', () => {
  it('does not format the values by default', () => {
    renderEditor({});

    expect(screen.getByRole('checkbox', { name: 'Format values' })).not.toBeChecked();
    expect(screen.queryByRole('combobox', { name: 'Unit' })).not.toBeInTheDocument();
  });

  it('enables the formatting of the values with the default format', () => {
    const onChange = vi.fn();
    renderEditor({ selection: { enabled: true } }, onChange);

    userEvent.click(screen.getByRole('checkbox', { name: 'Format values' }));

    expect(onChange).toHaveBeenCalledWith({ selection: { enabled: true }, format: DEFAULT_FORMAT });
  });

  it('shows the format controls when the values are formatted', () => {
    renderEditor({ format: { unit: 'bytes' } });

    expect(screen.getByRole('checkbox', { name: 'Format values' })).toBeChecked();
    expect(screen.getByRole('combobox', { name: 'Unit' })).toHaveValue('Bytes (IEC)');
  });

  it('displays the values as returned by the query when the formatting is disabled', () => {
    const onChange = vi.fn();
    renderEditor({ format: { unit: 'bytes' }, selection: { enabled: true } }, onChange);

    userEvent.click(screen.getByRole('checkbox', { name: 'Format values' }));

    expect(onChange).toHaveBeenCalledWith({ selection: { enabled: true }, format: undefined });
  });
});
