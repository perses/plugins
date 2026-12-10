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

import type { VariableStateMap } from '@perses-dev/components';
import type * as PluginSystemModule from '@perses-dev/plugin-system';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import type { CanvasTheme } from '../../hooks/useCanvasTheme';
import type { CanvasSpec, NodeSpec } from '../../model';
import { PanelNodeLayer } from './PanelNodeLayer';

vi.mock('@perses-dev/plugin-system', async (importOriginal) => ({
  ...(await importOriginal<typeof PluginSystemModule>()),
  useAllVariableValues: (): VariableStateMap => ({
    host: { value: 'example.com', loading: false },
    target: { value: 'javascript:alert(document.domain)', loading: false },
  }),
}));

vi.mock('../../hooks/useCanvasTheme', () => ({
  useCanvasTheme: (): Pick<CanvasTheme, 'connection' | 'nodeDefaultFill'> => ({
    connection: '#000000',
    nodeDefaultFill: '#ffffff',
  }),
}));

function renderNodeSpec(node: Partial<NodeSpec>): void {
  const spec: CanvasSpec = {
    nodes: [{ id: 'node', position: { x: 0, y: 0 }, width: 40, height: 40, kind: 'text', label: 'node', ...node }],
  };
  render(
    <svg>
      <PanelNodeLayer spec={spec} seriesByQueryIndex={new Map()} k={1} paletteColors={[]} />
    </svg>,
  );
}

describe('PanelNodeLayer', () => {
  it('links a node to its interpolated URL, opening in a new tab', () => {
    renderNodeSpec({ url: 'https://$host/status' });
    const link = screen.getByText('node').closest('a');
    expect(link?.getAttribute('href')).toBe('https://example.com/status');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('links a node to a relative URL', () => {
    renderNodeSpec({ url: '/projects/demo/dashboards/demo' });
    expect(screen.getByText('node').closest('a')?.getAttribute('href')).toBe('/projects/demo/dashboards/demo');
  });

  it.each(['javascript:alert(document.domain)', ' JaVa\tScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>'])(
    'does not link to the unsafe URL %j',
    (url) => {
      renderNodeSpec({ url });
      expect(screen.getByText('node').closest('a')).toBeNull();
    },
  );

  it('does not link to a URL whose scheme is provided by a variable', () => {
    renderNodeSpec({ url: '$target' });
    expect(screen.getByText('node').closest('a')).toBeNull();
  });

  it('shows a node tooltip on hover', async () => {
    renderNodeSpec({ tooltip: '17 results' });
    fireEvent.mouseOver(screen.getByText('node'));
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('17 results'));
  });

  it('opens the menu on right click', () => {
    renderNodeSpec({ menu: { items: [{ label: 'First query' }] } });
    fireEvent.contextMenu(screen.getByText('node'));
    expect(screen.getByRole('menuitem', { name: /First query/ })).toBeTruthy();
  });

  it('links a menu entry to its interpolated url and drops an unsafe one', () => {
    renderNodeSpec({
      menu: {
        items: [
          { label: 'Safe', url: 'https://example.com/a' },
          { label: 'Unsafe', url: 'javascript:alert(1)' },
        ],
      },
    });
    fireEvent.contextMenu(screen.getByText('node'));
    expect(screen.getByRole('menuitem', { name: /Safe/ }).getAttribute('href')).toBe('https://example.com/a');
    expect(screen.getByRole('menuitem', { name: /Unsafe/ }).getAttribute('href')).toBeNull();
  });

  it('does not open the menu on left click', () => {
    renderNodeSpec({ menu: { items: [{ label: 'First query' }] } });
    fireEvent.click(screen.getByText('node'));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('does not open an empty menu', () => {
    renderNodeSpec({ menu: { items: [] } });
    fireEvent.click(screen.getByText('node'));
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
