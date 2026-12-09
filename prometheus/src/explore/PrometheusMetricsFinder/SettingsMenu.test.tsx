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
import type { ReactElement } from 'react';
import { useState } from 'react';

import { SettingsMenu } from './PrometheusMetricsFinder';
import type { Settings } from './types';

function StatefulSettingsMenu({ onChange }: { onChange?: (value: Settings) => void }): ReactElement {
  const [value, setValue] = useState<Settings>({
    isMetadataEnabled: false,
    isPanelEnabled: false,
  });
  return (
    <SettingsMenu
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

vi.mock('@perses-dev/explore', () => ({
  useExplorerQueryParams: (): unknown => ({}),
}));

function openMenu(onChange?: (value: Settings) => void): void {
  render(<StatefulSettingsMenu onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'settings' }));
}

describe('SettingsMenu', () => {
  it.each(['Enable Metadata', 'Enable Time Series Chart'])('should tick %s when its checkbox is clicked', (name) => {
    const onChange = vi.fn();
    openMenu(onChange);

    const checkbox = screen.getByRole('checkbox', { name });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);

    expect(checkbox).toBeChecked();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it.each(['Enable Metadata', 'Enable Time Series Chart'])(
    'should toggle %s once when its label is clicked',
    (name) => {
      const onChange = vi.fn();
      openMenu(onChange);

      fireEvent.click(screen.getByText(name));
      expect(screen.getByRole('checkbox', { name })).toBeChecked();
      expect(onChange).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByText(name));
      expect(screen.getByRole('checkbox', { name })).not.toBeChecked();
      expect(onChange).toHaveBeenCalledTimes(2);
    },
  );

  it('should keep the two settings independent', () => {
    openMenu();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Enable Metadata' }));

    expect(screen.getByRole('checkbox', { name: 'Enable Metadata' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Enable Time Series Chart' })).not.toBeChecked();
  });
});
