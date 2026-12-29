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

import { createTheme } from '@mui/material';
import { render, screen } from '@testing-library/react';

import type { CanvasTheme } from '../../hooks/useCanvasTheme';
import type { NodeSpec } from '../../model';
import { BADGE_FONT_SIZE, BADGE_HEIGHT, badgeWidth } from '../../utils/badgePlacement';
import { NodeDecorations } from './NodeDecorations';

const theme = {
  status: { ok: '#00ff00', info: '#0000ff', warning: '#ffff00', error: '#ff0000' },
  // As in the real theme, where both are the panel's paper colour: a badge that borrows either for
  // its outline disappears into the background.
  nodeStroke: '#ffffff',
  text: '#111111',
  background: '#ffffff',
  contrastText: (background: string) => createTheme().palette.getContrastText(background),
} as CanvasTheme;

vi.mock('../../hooks/useCanvasTheme', () => ({
  useCanvasTheme: (): CanvasTheme => theme,
}));

function makeNode(overrides: Partial<NodeSpec> = {}): NodeSpec {
  return {
    id: 'n1',
    position: { x: 0, y: 0 },
    width: 48,
    height: 48,
    kind: 'icon',
    ...overrides,
  };
}

function renderDecorations(node: NodeSpec): void {
  render(
    <svg>
      <NodeDecorations node={node} />
    </svg>,
  );
}

function glyphEl(status: string): Element {
  const el = document.querySelector(`[data-status-glyph="${status}"]`);
  if (!el) throw new Error(`no ${status} glyph`);
  return el;
}

function glyphOrigin(status: string): { x: number; y: number } {
  const group = glyphEl(status).closest('g');
  const [, x, y] = /translate\((-?[\d.]+),\s*(-?[\d.]+)\)/.exec(group?.getAttribute('transform') ?? '') ?? [];
  return { x: Number(x), y: Number(y) };
}

function badgeOrigin(text: string): { x: number; y: number } {
  const group = screen.getByText(text).closest('g');
  const [, x, y] = /translate\((-?[\d.]+),\s*(-?[\d.]+)\)/.exec(group?.getAttribute('transform') ?? '') ?? [];
  return { x: Number(x), y: Number(y) };
}

describe('NodeDecorations', () => {
  it('renders nothing for a node with no status or badges', () => {
    const { container } = render(
      <svg>
        <NodeDecorations node={makeNode()} />
      </svg>,
    );
    expect(container.querySelector('svg')?.children).toHaveLength(0);
  });

  it('renders one badge per entry with its text', () => {
    renderDecorations(makeNode({ badges: [{ text: '17' }, { text: '3/17' }] }));
    expect(screen.getByText('17')).toBeTruthy();
    expect(screen.getByText('3/17')).toBeTruthy();
  });

  it('tucks the badges of a rectangle node into its bottom-right corner', () => {
    renderDecorations(makeNode({ kind: 'rectangle', badges: [{ text: '17' }] }));
    // Node is 48x48 centred on the origin.
    expect(badgeOrigin('17')).toEqual({ x: 24 - badgeWidth('17'), y: 24 - BADGE_HEIGHT });
  });

  it('centres the badges of an icon node on its circle rim at 45 degrees, bottom right', () => {
    renderDecorations(makeNode({ kind: 'icon', badges: [{ text: '17' }] }));
    // 48x48 node: the circle has radius 24 plus a 2px gap.
    const c = 26 * Math.SQRT1_2;
    expect(badgeOrigin('17').x).toBeCloseTo(c - badgeWidth('17') / 2);
    expect(badgeOrigin('17').y).toBeCloseTo(c - BADGE_HEIGHT / 2);
  });

  it('centres the status glyph badge of an icon node on its circle rim at 45 degrees', () => {
    renderDecorations(makeNode({ kind: 'icon', status: 'error' }));
    // 48x48 node: the circle has radius 26, so 45 degrees is 26 * sqrt(1/2) from each axis. The
    // glyph badge is badgeWidth wide and badgeHeight tall.
    const c = 26 * Math.SQRT1_2;
    expect(glyphOrigin('error').x).toBeCloseTo(-c - BADGE_HEIGHT / 2);
    expect(glyphOrigin('error').y).toBeCloseTo(-c - BADGE_HEIGHT / 2);
  });

  it('draws the warning mark in the contrast colour, not always white', () => {
    renderDecorations(makeNode({ kind: 'rectangle', status: 'warning' }));
    const mark = glyphEl('warning').querySelectorAll('path')[1];
    expect(mark?.getAttribute('fill')).toBe(theme.contrastText('#ffff00'));
  });

  it('tucks the status glyph badge of a rectangle node into its bounding box corner', () => {
    renderDecorations(makeNode({ kind: 'rectangle', status: 'error' }));
    // Node is 48x48 centred on the origin.
    expect(glyphOrigin('error')).toEqual({ x: -24, y: -24 });
  });

  it('stacks several badges in a row without overlapping', () => {
    renderDecorations(makeNode({ kind: 'rectangle', badges: [{ text: 'a' }, { text: 'b' }] }));
    expect(badgeOrigin('b').x - badgeOrigin('a').x).toBeGreaterThanOrEqual(badgeWidth('a'));
    expect(badgeOrigin('b').y).toBe(badgeOrigin('a').y);
    // The row ends at the node's right edge.
    expect(badgeOrigin('b').x + badgeWidth('b')).toBeCloseTo(24);
  });

  describe('status badge', () => {
    it.each([
      ['info', '#0000ff'],
      ['error', '#ff0000'],
    ] as const)('flags %s with a glyph in the status colour on the top-left corner', (status, color) => {
      renderDecorations(makeNode({ status }));
      const badge = glyphEl(status).closest('g');
      expect(badge?.querySelector('rect')?.getAttribute('fill')).toBe(color);
      expect(glyphOrigin(status).x).toBeLessThan(0);
      expect(glyphOrigin(status).y).toBeLessThan(0);
    });

    it('draws the warning triangle directly in the status colour, with no circle behind it', () => {
      renderDecorations(makeNode({ status: 'warning' }));
      const glyph = glyphEl('warning');
      expect(glyph.closest('g')?.querySelector('rect')).toBeNull();
      const [triangle, mark] = Array.from(glyph.querySelectorAll('path'));
      expect(triangle?.getAttribute('fill')).toBe('#ffff00');
      // The exclamation mark takes the contrast colour, not a cut-out.
      expect(mark?.getAttribute('fill')).toBe(theme.contrastText('#ffff00'));
      expect(glyphOrigin('warning').x).toBeLessThan(0);
      expect(glyphOrigin('warning').y).toBeLessThan(0);
    });

    it('adds no badge for ok', () => {
      const { container } = render(
        <svg>
          <NodeDecorations node={makeNode({ status: 'ok' })} />
        </svg>,
      );
      expect(container.querySelectorAll('text')).toHaveLength(0);
    });

    it('keeps the status glyph badge clear of the node own badges', () => {
      renderDecorations(makeNode({ status: 'error', badges: [{ text: '4' }] }));
      // The glyph badge sits on the top-left corner; the node's own badges on the bottom-right.
      expect(badgeOrigin('4').y).toBeGreaterThan(glyphOrigin('error').y);
    });
  });

  it('picks dark or white badge text for contrast with the badge colour, per the MUI theme', () => {
    renderDecorations(
      makeNode({
        badges: [
          { text: 'w', status: 'warning' },
          { text: 'e', status: 'info' },
        ],
      }),
    );
    // Yellow is light, blue is dark.
    expect(screen.getByText('w').getAttribute('fill')).toBe('rgba(0, 0, 0, 0.87)');
    expect(screen.getByText('e').getAttribute('fill')).toBe('#fff');
  });

  it('colours a badge by its status', () => {
    renderDecorations(makeNode({ badges: [{ text: '2', status: 'error' }] }));
    const badge = screen.getByText('2').closest('g')?.querySelector('rect, circle, ellipse');
    expect(badge?.getAttribute('fill')).toBe('#ff0000');
  });

  it('draws a badge with no status with an outline that stands out from the panel', () => {
    renderDecorations(makeNode({ badges: [{ text: '7' }] }));
    const pill = screen.getByText('7').closest('g')?.querySelector('rect');
    const stroke = pill?.getAttribute('stroke');
    expect(stroke).toBeTruthy();
    expect(stroke).not.toBe(theme.background);
    expect(stroke).not.toBe(theme.nodeStroke);
  });

  it('draws badges in node coordinates so they scale with the canvas like the label', () => {
    renderDecorations(makeNode({ badges: [{ text: '9' }] }));
    // No counter-scale on the badge group: the zoom transform above it is the only scale applied,
    // so the badge and the caption zoom together.
    const group = screen.getByText('9').closest('g');
    expect(/scale\(/.test(group?.getAttribute('transform') ?? '')).toBe(false);
  });

  it('centres the badge text vertically in the pill', () => {
    renderDecorations(makeNode({ badges: [{ text: '9' }] }));
    const pill = screen.getByText('9').closest('g')?.querySelector('rect');
    const text = screen.getByText('9');
    const height = Number(pill?.getAttribute('height'));
    // The baseline is dropped 0.35em below the pill's midline, the optical centre for digits.
    expect(Number(text.getAttribute('y'))).toBeCloseTo(height / 2);
    expect(text.getAttribute('dy')).toBe('0.35em');
  });

  it.each(['info', 'error'] as const)('centres the %s glyph in its pill', (status) => {
    renderDecorations(makeNode({ status }));
    const glyph = glyphEl(status);
    const pill = glyph.closest('g')?.querySelector('rect');
    const [width, height] = [Number(pill?.getAttribute('width')), Number(pill?.getAttribute('height'))];
    const [x, y, size] = [glyph.getAttribute('x'), glyph.getAttribute('y'), glyph.getAttribute('width')].map(Number);
    expect(Number(x) + Number(size) / 2).toBeCloseTo(width / 2);
    expect(Number(y) + Number(size) / 2).toBeCloseTo(height / 2);
  });

  it('draws badge text at the badge font size', () => {
    renderDecorations(makeNode({ badges: [{ text: '1' }] }));
    expect(Number(screen.getByText('1').getAttribute('font-size'))).toBe(BADGE_FONT_SIZE);
  });
});
