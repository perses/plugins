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

import type { CanvasTheme } from '../../hooks/useCanvasTheme';
import type { MenuItem } from '../../model';
import { ItemMenu } from './ItemMenu';

vi.mock('../../hooks/useCanvasTheme', () => ({
  useCanvasTheme: (): CanvasTheme =>
    ({
      status: { ok: '#0f0', info: '#00f', warning: '#ff0', error: '#f00' },
      contrastText: (background: string) => (background === '#ff0' ? '#000' : '#fff'),
    }) as CanvasTheme,
}));

const items: MenuItem[] = [
  { label: 'Open first', url: 'https://example.com/a', badges: [{ text: '12', status: 'error' }] },
  { label: 'Open second', url: 'https://example.com/b' },
  { label: 'Nothing here' },
];

const anchor = { x: 10, y: 20 };

function renderMenu(overrides: { items?: MenuItem[]; onClose?: () => void } = {}): { onClose: () => void } {
  const onClose = overrides.onClose ?? vi.fn();
  render(<ItemMenu items={overrides.items ?? items} anchor={anchor} onClose={onClose} />);
  return { onClose };
}

describe('ItemMenu', () => {
  it('renders nothing when anchor is null', () => {
    render(<ItemMenu items={items} anchor={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('sets a contrasting text colour on a status badge', () => {
    renderMenu({
      items: [
        {
          label: 'x',
          url: 'https://example.com',
          badges: [{ text: '3', status: 'warning' }],
        },
      ],
    });
    expect(getComputedStyle(screen.getByText('3').closest('.MuiChip-root') as Element).color).toBe('rgb(0, 0, 0)');
  });

  it('shows the title above the entries without making it an entry', () => {
    render(<ItemMenu title="Pod" items={items} anchor={anchor} onClose={vi.fn()} />);
    expect(screen.getByText('Pod')).toBeTruthy();
    expect(screen.getAllByRole('menuitem')).toHaveLength(3);
  });

  it('renders one entry per item with its label and badges', () => {
    renderMenu();
    expect(screen.getAllByRole('menuitem')).toHaveLength(3);
    expect(screen.getByText('Open first')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
  });

  it('renders an entry with a url as a plain link, so the user chooses the tab', () => {
    renderMenu();
    const link = screen.getByRole('menuitem', { name: /Open first/ });
    expect(link.getAttribute('href')).toBe('https://example.com/a');
    expect(link.getAttribute('target')).toBeNull();
    expect(link.getAttribute('rel')).toBeNull();
    expect(link.getAttribute('aria-disabled')).toBeNull();
  });

  it('closes when a link is clicked', async () => {
    const { onClose } = renderMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: /Open first/ }));
    expect(onClose).toHaveBeenCalled();
  });

  it('renders an entry with no url as disabled', () => {
    renderMenu();
    const entry = screen.getByRole('menuitem', { name: /Nothing here/ });
    expect(entry.getAttribute('aria-disabled')).toBe('true');
    expect(entry.getAttribute('href')).toBeNull();
  });

  it('shows the full label as a title, for when it is truncated', () => {
    const label = 'A very long menu label that cannot fit';
    renderMenu({ items: [{ label }] });
    expect(screen.getByText(label).getAttribute('title')).toBe(label);
  });

  it('closes on Escape', async () => {
    const { onClose } = renderMenu();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('moves between entries with arrow keys', async () => {
    renderMenu();
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent).toContain('Open first');
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement?.textContent).toContain('Open second');
  });
});
