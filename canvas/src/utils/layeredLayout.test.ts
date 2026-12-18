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

import type { EdgeSpec, NodeSpec } from '../model';
import { layeredLayout } from './layeredLayout';

function makeNode(id: string): NodeSpec {
  return { id, position: { x: 0, y: 0 }, width: 48, height: 48, kind: 'icon' };
}

function makeEdge(id: string, source: string, target: string): EdgeSpec {
  return { id, source, target };
}

function positionOf(nodes: NodeSpec[], id: string): { x: number; y: number } {
  const node = nodes.find((candidate) => candidate.id === id);
  if (node === undefined) throw new Error(`no node ${id}`);
  return node.position;
}

/** Centre of the bounding box of the node shapes (not just their centre points). */
function boundsCentre(nodes: NodeSpec[]): { x: number; y: number } {
  const minX = Math.min(...nodes.map((n) => n.position.x - n.width / 2));
  const maxX = Math.max(...nodes.map((n) => n.position.x + n.width / 2));
  const minY = Math.min(...nodes.map((n) => n.position.y - n.height / 2));
  const maxY = Math.max(...nodes.map((n) => n.position.y + n.height / 2));
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

describe('layeredLayout', () => {
  it('places a two-node chain with the target below the source for TB', () => {
    const laidOut = layeredLayout([makeNode('a'), makeNode('b')], [makeEdge('e1', 'a', 'b')], 'TB');
    expect(positionOf(laidOut, 'b').y).toBeGreaterThan(positionOf(laidOut, 'a').y);
  });

  it('places a two-node chain with the target right of the source for LR', () => {
    const laidOut = layeredLayout([makeNode('a'), makeNode('b')], [makeEdge('e1', 'a', 'b')], 'LR');
    expect(positionOf(laidOut, 'b').x).toBeGreaterThan(positionOf(laidOut, 'a').x);
  });

  it('produces identical positions when the input arrays are reordered', () => {
    const nodes = [makeNode('a'), makeNode('b'), makeNode('c')];
    const edges = [makeEdge('e1', 'a', 'b'), makeEdge('e2', 'a', 'c')];
    const first = layeredLayout(nodes, edges, 'TB');
    const second = layeredLayout(nodes.toReversed(), edges.toReversed(), 'TB');
    for (const node of nodes) {
      expect(positionOf(second, node.id)).toEqual(positionOf(first, node.id));
    }
  });

  it('returns nodes in the caller’s order', () => {
    const nodes = [makeNode('c'), makeNode('a'), makeNode('b')];
    const laidOut = layeredLayout(nodes, [makeEdge('e1', 'a', 'b')], 'TB');
    expect(laidOut.map((node) => node.id)).toEqual(['c', 'a', 'b']);
  });

  it('terminates and positions every node for a cyclic graph', () => {
    const nodes = [makeNode('a'), makeNode('b'), makeNode('c')];
    const edges = [makeEdge('e1', 'a', 'b'), makeEdge('e2', 'b', 'c'), makeEdge('e3', 'c', 'a')];
    const laidOut = layeredLayout(nodes, edges, 'TB');
    expect(laidOut).toHaveLength(3);
    expect(laidOut.every((node) => Number.isFinite(node.position.x) && Number.isFinite(node.position.y))).toBe(true);
  });

  it('positions 300 nodes', () => {
    const nodes = Array.from({ length: 300 }, (_, i) => makeNode(`n${i}`));
    const edges = Array.from({ length: 299 }, (_, i) => makeEdge(`e${i}`, `n${i}`, `n${i + 1}`));
    const laidOut = layeredLayout(nodes, edges, 'TB');
    expect(laidOut).toHaveLength(300);
    expect(new Set(laidOut.map((node) => `${node.position.x},${node.position.y}`)).size).toBe(300);
  });

  // CanvasPanel offsets generated graphs by the viewport centre on the assumption that the layout
  // is centred on the origin, as the force layout is. An uncentred layout starts at the panel's
  // middle and runs off the bottom/right edge.
  it.each(['TB', 'LR'] as const)('centres the graph on the origin for %s', (direction) => {
    const nodes = ['a', 'b', 'c', 'd', 'e'].map(makeNode);
    const edges = [
      makeEdge('e1', 'a', 'b'),
      makeEdge('e2', 'a', 'c'),
      makeEdge('e3', 'b', 'd'),
      makeEdge('e4', 'c', 'e'),
    ];
    const centre = boundsCentre(layeredLayout(nodes, edges, direction));
    expect(centre.x).toBeCloseTo(0, 5);
    expect(centre.y).toBeCloseTo(0, 5);
  });

  // Generated nodes carry their caption under the node, and edges carry labels at their midpoints;
  // dagre only knows node shapes, so without room reserved for both, captions run into the next rank.
  it('leaves room for a caption and an edge label between ranks', () => {
    const laidOut = layeredLayout([makeNode('a'), makeNode('b')], [makeEdge('e1', 'a', 'b')], 'TB');
    const gap = positionOf(laidOut, 'b').y - positionOf(laidOut, 'a').y - 48;
    expect(gap).toBeGreaterThanOrEqual(48);
  });

  it('puts the edge label midpoint below the caption of the source node', () => {
    const laidOut = layeredLayout([makeNode('a'), makeNode('b')], [makeEdge('e1', 'a', 'b')], 'TB');
    const gap = positionOf(laidOut, 'b').y - positionOf(laidOut, 'a').y - 48;
    // Caption text spans 12-30px below the node's bottom edge; the pill is centred mid-gap and
    // about 16px tall, so it must start below that.
    expect(gap / 2 - 8).toBeGreaterThanOrEqual(36 - 24 + 18);
  });

  it('lays out a reciprocal pair the same whichever way round its edge was generated', () => {
    const nodes = [makeNode('a'), makeNode('b'), makeNode('c')];
    const forward = layeredLayout(
      nodes,
      [{ ...makeEdge('e', 'a', 'b'), bidirectional: true }, makeEdge('f', 'b', 'c')],
      'TB',
    );
    const reversed = layeredLayout(
      nodes,
      [{ ...makeEdge('e', 'b', 'a'), bidirectional: true }, makeEdge('f', 'b', 'c')],
      'TB',
    );
    for (const node of nodes) {
      expect(positionOf(reversed, node.id)).toEqual(positionOf(forward, node.id));
    }
  });

  it('keeps the direction of an edge that is not bidirectional', () => {
    const nodes = [makeNode('a'), makeNode('b')];
    const laidOut = layeredLayout(nodes, [makeEdge('e', 'b', 'a')], 'TB');
    expect(positionOf(laidOut, 'a').y).toBeGreaterThan(positionOf(laidOut, 'b').y);
  });

  it('keeps siblings in a rank far enough apart for their captions', () => {
    const nodes = [makeNode('a'), makeNode('b'), makeNode('c')];
    const edges = [makeEdge('e1', 'a', 'b'), makeEdge('e2', 'a', 'c')];
    const laidOut = layeredLayout(nodes, edges, 'TB');
    expect(Math.abs(positionOf(laidOut, 'b').x - positionOf(laidOut, 'c').x)).toBeGreaterThanOrEqual(96);
  });

  it('keeps ranks far enough apart for captions when laid out left to right', () => {
    const laidOut = layeredLayout([makeNode('a'), makeNode('b')], [makeEdge('e1', 'a', 'b')], 'LR');
    expect(positionOf(laidOut, 'b').x - positionOf(laidOut, 'a').x).toBeGreaterThanOrEqual(120);
  });

  it('returns the single node at the origin', () => {
    const laidOut = layeredLayout([makeNode('a')], [], 'TB');
    expect(positionOf(laidOut, 'a')).toEqual({ x: 0, y: 0 });
  });

  it('returns an empty array for no nodes', () => {
    expect(layeredLayout([], [], 'TB')).toEqual([]);
  });

  it('leaves input nodes unmutated', () => {
    const nodes = [makeNode('a'), makeNode('b')];
    layeredLayout(nodes, [makeEdge('e1', 'a', 'b')], 'TB');
    expect(nodes.every((node) => node.position.x === 0 && node.position.y === 0)).toBe(true);
  });

  it('ignores edges whose endpoints are not among the nodes', () => {
    const laidOut = layeredLayout([makeNode('a')], [makeEdge('e1', 'a', 'missing')], 'TB');
    expect(laidOut).toHaveLength(1);
  });
});
