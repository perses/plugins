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
import { vi } from 'vitest';

import type { CanvasSpec } from '../../model';
import { GraphLayoutSettings } from './GraphLayoutSettings';

function renderSettings(value: CanvasSpec = {}, isGenerated = true): { onChange: (next: CanvasSpec) => void } {
  const onChange = vi.fn();
  render(<GraphLayoutSettings value={value} onChange={onChange} isGenerated={isGenerated} />);
  return { onChange };
}

async function choose(label: string, option: string): Promise<void> {
  await userEvent.click(screen.getByLabelText(label));
  await userEvent.click(screen.getByRole('option', { name: option }));
}

describe('GraphLayoutSettings', () => {
  it('shows the force default for a generated graph without a layout', () => {
    renderSettings();
    expect(screen.getByLabelText('Layout').textContent).toContain('Default (force)');
  });

  it('shows authored positions for a manual graph without a layout', () => {
    renderSettings({}, false);
    expect(screen.getByLabelText('Layout').textContent).toContain('None (authored positions)');
  });

  it('writes layout.kind when the user picks Top down', async () => {
    const { onChange } = renderSettings();
    await choose('Layout', 'Top down');
    expect(onChange).toHaveBeenCalledWith({ layout: { kind: 'top-down' } });
  });

  it('writes layout.kind when the user picks Left to right on a manual graph', async () => {
    const { onChange } = renderSettings({}, false);
    await choose('Layout', 'Left to right');
    expect(onChange).toHaveBeenCalledWith({ layout: { kind: 'left-right' } });
  });

  it('writes an explicit force layout', async () => {
    const { onChange } = renderSettings();
    await choose('Layout', 'Force');
    expect(onChange).toHaveBeenCalledWith({ layout: { kind: 'force' } });
  });

  it('removes the layout field when the user returns to the default', async () => {
    const { onChange } = renderSettings({ layout: { kind: 'left-right' } });
    await choose('Layout', 'Default (force)');
    expect(onChange).toHaveBeenCalledWith({});
  });
});
