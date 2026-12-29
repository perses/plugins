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

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { CanvasTheme } from '../../hooks/useCanvasTheme';
import type { CanvasSpec, EdgeSpec } from '../../model';
import { PanelEdgeLayer } from './PanelEdgeLayer';

vi.mock('../../hooks/useCanvasTheme', () => ({
  useCanvasTheme: (): CanvasTheme =>
    ({
      labelBackground: '#ffffff',
      labelBorder: '#cccccc',
      labelText: '#111111',
      connection: '#000000',
      status: { ok: '#00ff00', info: '#0000ff', warning: '#ffff00', error: '#ff0000' },
    }) as CanvasTheme,
}));

const nodes: CanvasSpec['nodes'] = [
  { id: 'a', position: { x: 0, y: 0 }, width: 40, height: 40, kind: 'rectangle' },
  { id: 'b', position: { x: 200, y: 0 }, width: 40, height: 40, kind: 'rectangle' },
];

function renderEdges(edges: EdgeSpec[]): HTMLElement {
  const { container } = render(
    <svg>
      <PanelEdgeLayer spec={{ nodes, edges }} seriesByQueryIndex={new Map()} k={1} paletteColors={[]} />
    </svg>,
  );
  return container;
}

function lineYs(container: HTMLElement): number[] {
  return [...container.querySelectorAll('line')].map((line) => Number(line.getAttribute('y1')));
}

describe('PanelEdgeLayer', () => {
  it('draws a static edge label from the data', () => {
    renderEdges([{ id: 'e1', source: 'a', target: 'b', label: 'depends on' }]);
    expect(screen.getByText('depends on')).toBeTruthy();
  });

  it('draws no line for a self-edge, which canvas cannot route yet', () => {
    const container = renderEdges([{ id: 'e1', source: 'a', target: 'a' }]);
    expect(container.querySelectorAll('line')).toHaveLength(0);
  });

  it('shows an edge tooltip on hover', async () => {
    renderEdges([{ id: 'e1', source: 'a', target: 'b', label: 'owns', tooltip: 'owned since boot' }]);
    fireEvent.mouseOver(screen.getByText('owns'));
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('owned since boot'));
  });

  it('shows a tooltip when hovering an edge that has no label', async () => {
    renderEdges([{ id: 'e1', source: 'a', target: 'b', tooltip: 'owned since boot' }]);
    fireEvent.mouseOver(screen.getByTestId('edge-hit-area'));
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('owned since boot'));
  });

  it('makes a tooltipped edge a keyboard focus stop that opens its tooltip', async () => {
    const container = renderEdges([{ id: 'e1', source: 'a', target: 'b', tooltip: 'owned since boot' }]);
    const stop = container.querySelector<SVGGElement>('g[tabindex="0"]');
    expect(stop?.getAttribute('aria-label')).toBe('owned since boot');
    // jsdom never reports :focus-visible, which the tooltip requires before it opens on focus.
    const matches = Element.prototype.matches;
    const spy = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector === ':focus-visible' || matches.call(this, selector);
    });
    await userEvent.tab();
    expect(document.activeElement).toBe(stop);
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('owned since boot'));
    spy.mockRestore();
  });

  it('does not make an edge without a tooltip focusable', () => {
    const container = renderEdges([{ id: 'e1', source: 'a', target: 'b' }]);
    expect(container.querySelector('[tabindex]')).toBeNull();
  });

  it('adds no hover target to an edge without a tooltip', () => {
    renderEdges([{ id: 'e1', source: 'a', target: 'b' }]);
    expect(screen.queryByTestId('edge-hit-area')).toBeNull();
  });

  it('keeps a lone edge on the straight line between its nodes', () => {
    const container = renderEdges([{ id: 'e1', source: 'a', target: 'b' }]);
    expect(lineYs(container).every((y) => y === 0)).toBe(true);
  });
});
