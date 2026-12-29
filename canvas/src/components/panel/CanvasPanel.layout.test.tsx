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

import { ChartsProvider, testChartsTheme } from '@perses-dev/components';
import type { VariableStateMap } from '@perses-dev/components';
import type * as PluginSystemModule from '@perses-dev/plugin-system';
import type { TimeSeriesData } from '@perses-dev/spec';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { CanvasTheme } from '../../hooks/useCanvasTheme';
import type { CanvasProps, CanvasSpec, GraphLayoutSpec } from '../../model';
import { CanvasPanel } from './CanvasPanel';

const layeredLayout = vi.hoisted(() => vi.fn());
vi.mock('../../utils/layeredLayout', () => ({ layeredLayout }));

const layoutGraph = vi.hoisted(() => vi.fn());
vi.mock('../../utils/graphLayout', () => ({ layoutGraph }));

vi.mock('@perses-dev/plugin-system', async (importOriginal) => ({
  ...(await importOriginal<typeof PluginSystemModule>()),
  useAllVariableValues: (): VariableStateMap => ({}),
}));

vi.mock('../../hooks/useCanvasTheme', () => ({
  useCanvasTheme: (): CanvasTheme =>
    ({
      palette: [],
      connection: '#000000',
      nodeDefaultFill: '#ffffff',
      labelBackground: '#ffffff',
      labelBorder: '#cccccc',
      labelText: '#111111',
      background: '#ffffff',
      divider: '#cccccc',
      text: '#111111',
      nodeStroke: '#ffffff',
      selection: '#ff9900',
      snapHighlight: '#00ff00',
      status: { ok: '#00ff00', info: '#0000ff', warning: '#ffff00', error: '#ff0000' },
      contrastText: () => '#000000',
    }) as CanvasTheme,
}));

function series(instance: string): TimeSeriesData['series'][number] {
  return { name: instance, labels: { instance }, values: [[0, 1]] };
}

const queryResults: CanvasProps['queryResults'] = [
  {
    definition: { kind: 'TimeSeriesQuery', spec: { plugin: { kind: 'Test', spec: {} } } },
    data: { series: [series('a'), series('b')] },
  },
];

const manualNodes: CanvasSpec['nodes'] = [
  { id: 'a', kind: 'rectangle', position: { x: 10, y: 20 }, width: 40, height: 40 },
  { id: 'b', kind: 'rectangle', position: { x: 200, y: 20 }, width: 40, height: 40 },
];

function renderPanel(layout?: GraphLayoutSpec, manual = false): void {
  const spec: CanvasSpec = manual
    ? { nodes: manualNodes, edges: [{ id: 'e', source: 'a', target: 'b' }], layout }
    : { graphGeneration: { enabled: true, nodeQueryIndex: 0, nodeIdLabel: 'instance' }, layout };
  render(
    <ChartsProvider chartsTheme={testChartsTheme}>
      <CanvasPanel spec={spec} queryResults={queryResults} contentDimensions={{ width: 600, height: 400 }} />
    </ChartsProvider>,
  );
}

function choose(label: string): void {
  userEvent.click(screen.getByRole('button', { name: 'Layout' }));
  userEvent.click(screen.getByRole('menuitem', { name: label }));
}

function menuLabels(): string[] {
  userEvent.click(screen.getByRole('button', { name: 'Layout' }));
  const labels = screen.getAllByRole('menuitem').map((item) => item.textContent ?? '');
  userEvent.keyboard('{Escape}');
  return labels;
}

function checkedItem(): string | undefined {
  userEvent.click(screen.getByRole('button', { name: 'Layout' }));
  const checked = screen.getAllByRole('menuitem').find((item) => item.classList.contains('Mui-selected'));
  userEvent.keyboard('{Escape}');
  return checked?.textContent ?? undefined;
}

describe('CanvasPanel layout selection', () => {
  beforeEach(() => {
    layeredLayout.mockReset().mockReturnValue([]);
    layoutGraph.mockReset().mockReturnValue([]);
  });

  it('uses the force layout by default for a generated graph', () => {
    renderPanel();
    expect(layoutGraph).toHaveBeenCalled();
    expect(layeredLayout).not.toHaveBeenCalled();
  });

  it('uses the top-down layout when the spec asks for it', async () => {
    renderPanel({ kind: 'top-down' });
    await waitFor(() => expect(layeredLayout).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'TB'));
    expect(layoutGraph).not.toHaveBeenCalled();
  });

  it('uses the left-right layout when the spec asks for it', async () => {
    renderPanel({ kind: 'left-right' });
    await waitFor(() => expect(layeredLayout).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'LR'));
  });

  describe('manual graph', () => {
    it('keeps the authored positions when the spec has no layout', () => {
      renderPanel(undefined, true);
      expect(layoutGraph).not.toHaveBeenCalled();
      expect(layeredLayout).not.toHaveBeenCalled();
    });

    it('lays out the authored nodes with force when asked', () => {
      renderPanel({ kind: 'force' }, true);
      expect(layoutGraph).toHaveBeenCalledWith(manualNodes, [{ id: 'e', source: 'a', target: 'b' }]);
    });

    it('lays out the authored nodes top down when asked', async () => {
      renderPanel({ kind: 'top-down' }, true);
      await waitFor(() =>
        expect(layeredLayout).toHaveBeenCalledWith(manualNodes, [{ id: 'e', source: 'a', target: 'b' }], 'TB'),
      );
      expect(layoutGraph).not.toHaveBeenCalled();
    });
  });

  describe('viewer layout control', () => {
    it('overrides the authored layout with the viewer choice', async () => {
      renderPanel({ kind: 'top-down' });
      await waitFor(() => expect(layeredLayout).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'TB'));
      choose('Force');
      expect(layoutGraph).toHaveBeenCalled();
    });

    it('lays out a manual graph when the viewer picks a layout', async () => {
      renderPanel(undefined, true);
      expect(layoutGraph).not.toHaveBeenCalled();
      choose('Left to right');
      await waitFor(() => expect(layeredLayout).toHaveBeenCalledWith(manualNodes, expect.anything(), 'LR'));
    });

    it('returns to the authored layout by choosing it again', async () => {
      renderPanel({ kind: 'top-down' });
      await waitFor(() => expect(layeredLayout).toHaveBeenCalledTimes(1));
      choose('Left to right');
      await waitFor(() => expect(layeredLayout).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), 'LR'));
      choose('Top down');
      // The top-down positions are still cached, so no relayout is needed.
      expect(layeredLayout).toHaveBeenCalledTimes(2);
    });

    it('returns a manual graph to its own positions with Preset', async () => {
      renderPanel(undefined, true);
      choose('Force');
      expect(layoutGraph).toHaveBeenCalledTimes(1);
      choose('Preset');
      expect(checkedItem()).toBe('Preset');
    });

    it('has no Preset for a graph with a layout, authored or implicit', () => {
      renderPanel({ kind: 'top-down' }, true);
      expect(menuLabels()).toEqual(['Force', 'Top down', 'Left to right']);
    });

    it('has no Preset for a generated graph', () => {
      renderPanel();
      expect(menuLabels()).toEqual(['Force', 'Top down', 'Left to right']);
    });

    it('offers Preset first for a manual graph with no layout', () => {
      renderPanel(undefined, true);
      expect(menuLabels()).toEqual(['Preset', 'Force', 'Top down', 'Left to right']);
      expect(checkedItem()).toBe('Preset');
    });

    it('checks the layout in effect', () => {
      renderPanel();
      expect(checkedItem()).toBe('Force');
    });

    it('checks the authored layout, then the viewer choice', async () => {
      renderPanel({ kind: 'top-down' });
      expect(checkedItem()).toBe('Top down');
      choose('Force');
      expect(checkedItem()).toBe('Force');
    });
  });
});
