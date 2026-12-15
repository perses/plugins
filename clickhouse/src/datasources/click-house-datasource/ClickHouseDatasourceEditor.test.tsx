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

import { fireEvent, render, screen } from '@testing-library/react';

import type { ClickHouseDatasourceSpec } from './click-house-datasource-types';
import { ClickHouseDatasourceEditor, parseSettingValue } from './ClickHouseDatasourceEditor';

// The HTTP settings are the ones of Perses: they are left out.
vi.mock('@perses-dev/plugin-system', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  HTTPSettingsEditor: (): null => null,
}));

function renderEditor(value: ClickHouseDatasourceSpec): ReturnType<typeof vi.fn> {
  const onChange = vi.fn();
  render(<ClickHouseDatasourceEditor value={value} onChange={onChange} />);
  return onChange;
}

describe('ClickHouseDatasourceEditor', () => {
  it('reads the values of the settings as typed', () => {
    expect(parseSettingValue('30')).toBe(30);
    expect(parseSettingValue('0.5')).toBe(0.5);
    expect(parseSettingValue('true')).toBe(true);
    expect(parseSettingValue('random')).toBe('random');
  });

  it('edits where the logs and the traces are, leaving out the empty settings', () => {
    const onChange = renderEditor({ directUrl: 'http://ch', logs: { table: 'app.logs' } });
    expect(screen.getByLabelText('Traces table')).toHaveAttribute('placeholder', 'otel_traces');

    fireEvent.change(screen.getByLabelText('Body column'), { target: { value: 'message' } });
    expect(onChange).toHaveBeenLastCalledWith({
      directUrl: 'http://ch',
      logs: { table: 'app.logs', bodyColumn: 'message' },
    });

    fireEvent.change(screen.getByLabelText('Logs table'), { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith({ directUrl: 'http://ch' });
  });

  it('edits the settings sent with every query', () => {
    const onChange = renderEditor({ directUrl: 'http://ch', settings: { max_execution_time: 30 } });

    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '60' } });
    expect(onChange).toHaveBeenLastCalledWith({ directUrl: 'http://ch', settings: { max_execution_time: 60 } });

    fireEvent.click(screen.getByRole('button', { name: 'Remove the setting max_execution_time' }));
    expect(onChange).toHaveBeenLastCalledWith({ directUrl: 'http://ch' });
  });
});
