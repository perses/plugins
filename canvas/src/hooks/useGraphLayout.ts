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

import { useEffect, useMemo, useState } from 'react';

import type { CanvasSpec, GraphLayoutKind, Point } from '../model';
import type { GeneratedGraph } from '../utils/graphGeneration';
import { topologyKeyOf } from '../utils/graphGeneration';
import { layoutGraph } from '../utils/graphLayout';
import type { layeredLayout as LayeredLayout } from '../utils/layeredLayout';

/** Loads the layered layout (and with it dagre) on first use; kept out of components for the React Compiler. */
function loadLayeredLayout(): Promise<{ layeredLayout: typeof LayeredLayout }> {
  return import('../utils/layeredLayout');
}

/**
 * The layout in effect: the viewer's override, else the authored `layout.kind`, else the default for
 * the kind of graph (force for a generated graph, none for a manual one, which keeps its positions).
 */
export function resolveLayoutKind(
  spec: CanvasSpec,
  generated: GeneratedGraph | undefined,
  layoutOverride?: GraphLayoutKind,
): GraphLayoutKind | undefined {
  return layoutOverride ?? spec.layout?.kind ?? (generated ? 'force' : undefined);
}

/**
 * Positions a graph automatically when a layout applies, and otherwise leaves the spec alone.
 * Returns the spec with node positions replaced by the layout, or `spec` itself when none applies.
 *
 * An absent `layout` means the default for the kind of graph: force for a generated graph, whose
 * nodes have no positions, and none for a manual graph, whose nodes keep the positions they were
 * authored with. An explicit layout positions either kind. `layoutOverride` (a viewer's transient
 * choice) takes precedence over the authored `layout.kind`.
 */
export function useGraphLayout(
  spec: CanvasSpec,
  generated: GeneratedGraph | undefined,
  contentDimensions: { width: number; height: number } | undefined,
  layoutOverride?: GraphLayoutKind,
): CanvasSpec {
  const layoutKind = resolveLayoutKind(spec, generated, layoutOverride);

  // The graph the layout positions: the generated one, or the authored one when a layout is set.
  const layoutNodes = generated?.nodes ?? (layoutKind ? spec.nodes : undefined);
  const layoutEdges = generated?.edges ?? (layoutKind ? spec.edges : undefined);
  const layered = layoutKind === 'top-down' || layoutKind === 'left-right';
  // Layered layouts space nodes by size, so their key includes it; the force layout ignores size.
  const topologyKey = useMemo(
    () => (layoutNodes === undefined ? '' : topologyKeyOf(layoutNodes, layoutEdges ?? [], layered)),
    [layoutNodes, layoutEdges, layered],
  );

  // Layouts are expensive (the force simulation is O(n²) per iteration) and must not rerun when only
  // metric values change. Cache just the origin-centered positions (keyed by node id) for a given
  // layout and topology, using React's sanctioned "adjust state during render" pattern: a value-only
  // refresh keeps the same key and reuses the cached positions, so the layout reruns only when the
  // layout choice or the set of nodes/edges changes. Caching positions rather than whole node specs
  // means appearance edits (default size, labels) still flow through from the current nodes below.
  const [layoutCache, setLayoutCache] = useState<{ key: string; positions: Map<string, Point> } | undefined>(undefined);
  const layoutKey = `${layoutKind}|${topologyKey}`;

  let positions = layoutCache?.positions;
  if (layoutNodes && layoutKind === 'force' && layoutCache?.key !== layoutKey) {
    const laidOut = layoutGraph(layoutNodes, layoutEdges ?? []);
    positions = new Map(laidOut.map((node) => [node.id, node.position]));
    setLayoutCache({ key: layoutKey, positions });
  } else if (!layoutNodes && layoutCache) {
    positions = undefined;
    setLayoutCache(undefined);
  }

  // The layered layouts need dagre, which only panels that use them should pay to load, so they run
  // asynchronously. Until one lands, the previous positions (if any) stay on screen.
  useEffect(() => {
    if (!layoutNodes || !layered || layoutCache?.key === layoutKey) return undefined;
    let cancelled = false;
    void loadLayeredLayout().then(({ layeredLayout }) => {
      if (cancelled) return;
      const laidOut = layeredLayout(layoutNodes, layoutEdges ?? [], layoutKind === 'left-right' ? 'LR' : 'TB');
      setLayoutCache({
        key: layoutKey,
        positions: new Map(laidOut.map((node) => [node.id, node.position])),
      });
    });
    return (): void => {
      cancelled = true;
    };
  }, [layoutNodes, layoutEdges, layered, layoutKind, layoutKey, layoutCache?.key]);

  const effectiveSpec: CanvasSpec = useMemo(() => {
    if (!layoutNodes || !positions) {
      return spec;
    }
    // The layouts center the graph on the origin (0, 0). Under the identity zoom transform the
    // origin is the SVG's top-left corner, so the graph would render clipped into that corner.
    // Offset every node by the viewport center so the graph sits in the middle of the panel.
    // Apply the cached position onto the current node (keeping its label/size), so appearance edits
    // take effect without rerunning the layout.
    const offsetX = (contentDimensions?.width ?? 600) / 2;
    const offsetY = (contentDimensions?.height ?? 400) / 2;
    const nodes = layoutNodes.map((node) => {
      const pos = positions.get(node.id) ?? node.position;
      return { ...node, position: { x: pos.x + offsetX, y: pos.y + offsetY } };
    });
    return { ...spec, nodes, edges: layoutEdges };
  }, [spec, layoutNodes, layoutEdges, positions, contentDimensions?.width, contentDimensions?.height]);

  return effectiveSpec;
}
