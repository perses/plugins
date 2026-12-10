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

import dagre from '@dagrejs/dagre';

import type { EdgeSpec, NodeSpec } from '../model';
import { layoutEndpoints } from './graphGeneration';

/** Gap between neighbouring nodes' footprints within a rank, in pixels. */
const NODE_SEPARATION = 16;
/** Gap between ranks, in pixels. Short edges keep correlated nodes close; edge labels are pill
 * chips centred on edge midpoints, so they remain legible even when wider than the gap. */
const RANK_SEPARATION = 32;
/**
 * Gap between ranks when ranks stack vertically. The caption hangs under each node, so the edge
 * midpoint (where the label pill sits) has to fall below it rather than on it.
 */
const RANK_SEPARATION_TOP_DOWN = 64;
/** Height reserved under a node for its caption. */
const CAPTION_HEIGHT = 24;
/**
 * Narrowest footprint a node gets. Captions are usually wider than the node they sit under, and are
 * only resolved from series values at render time, so layout cannot measure them; this keeps
 * neighbours from colliding for ordinary captions.
 */
const MIN_FOOTPRINT_WIDTH = 96;

const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : 1);

/**
 * Lays out a directed graph in ranks, the way a dependency or correlation graph reads best.
 *
 * Determinism matches the force layout's promise: nodes and edges are fed to dagre in id order, so
 * the same topology settles identically however the data was ordered. Positions are centred on the
 * origin, like the force layout's, and returned in the caller's node order; the input nodes are not
 * mutated.
 */
export function layeredLayout(nodes: NodeSpec[], edges: EdgeSpec[], direction: 'TB' | 'LR'): NodeSpec[] {
  const graph = new dagre.graphlib.Graph({ multigraph: true, directed: true });
  graph.setGraph({
    rankdir: direction,
    nodesep: NODE_SEPARATION,
    ranksep: direction === 'TB' ? RANK_SEPARATION_TOP_DOWN : RANK_SEPARATION,
  });
  graph.setDefaultEdgeLabel(() => ({}));

  const ids = new Set(nodes.map((node) => node.id));
  for (const node of nodes.toSorted(byId)) {
    // The footprint is the node plus its caption, so ranks and siblings are spaced for what is drawn.
    graph.setNode(node.id, {
      width: Math.max(node.width, MIN_FOOTPRINT_WIDTH),
      height: node.height + CAPTION_HEIGHT,
    });
  }
  for (const edge of edges.toSorted(byId)) {
    // A dangling endpoint would make dagre invent a zero-sized node and distort the ranks.
    const endpoints = layoutEndpoints(edge);
    if (endpoints && ids.has(endpoints[0]) && ids.has(endpoints[1])) {
      graph.setEdge(endpoints[0], endpoints[1], {}, edge.id);
    }
  }

  dagre.layout(graph);

  // Dagre reports footprint centres with its origin at the top-left of the drawing, whose size it
  // records on the graph. Each node sits at the top of its footprint (CAPTION_HEIGHT / 2 above its
  // centre), so the nodes themselves span [0, height - CAPTION_HEIGHT]; centring that span on the
  // origin cancels the caption offset, leaving a shift by half the drawing size.
  const { width = 0, height = 0 } = graph.graph();
  return nodes.map((node) => {
    const { x, y } = graph.node(node.id);
    return { ...node, position: { x: x - width / 2, y: y - height / 2 } };
  });
}
