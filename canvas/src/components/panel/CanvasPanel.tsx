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

import type { ThresholdOptions } from '@perses-dev/components';
import { useChartsTheme } from '@perses-dev/components';
import type { TimeSeries } from '@perses-dev/spec';
import type { MouseEvent, ReactElement } from 'react';
import { useCallback, useMemo, useState } from 'react';

import { useZoomContext, ZoomProvider } from '../../contexts/ZoomContext';
import { resolveLayoutKind, useGraphLayout } from '../../hooks/useGraphLayout';
import { useZoom } from '../../hooks/useZoom';
import type { CanvasProps, CanvasSpec, GraphLayoutKind } from '../../model';
import { buildGraphFromQueries } from '../../utils/graphGeneration';
import { scaleFromThresholds } from '../../utils/panelUtils';
import { nodeBoundingBox } from '../../utils/resizeUtils';
import { resolveMouseShortcut } from '../../utils/shortcuts';
import { BackgroundLayer, GlobalBackgroundLayer } from '../shared/BackgroundLayer';
import { PanelEdgeLayer } from './PanelEdgeLayer';
import { PanelNodeLayer } from './PanelNodeLayer';
import { legendHeight, LEGEND_WIDTH, ThresholdLegend } from './ThresholdLegend';
import type { LayoutControl } from './ZoomControls';
import { ZoomControls } from './ZoomControls';

// `userSelect: none` stops a left-button drag from starting a text selection that would preempt
// d3-zoom's pan tracking. Native `touchAction` is intentionally left at its default: pan/zoom here
// is mouse-only (`shouldStartGesture` rejects touch events), so suppressing touch-action would only
// break the page scroll a touchscreen user expects when swiping over the panel, with nothing gained.
const SVG_STYLE_BASE = { display: 'block', userSelect: 'none' } as const;
const EMPTY_THRESHOLDS: ThresholdOptions = {};
const LEGEND_MARGIN = 8;
const LEGEND_GAP = 8;

interface PanelSvgProps {
  svgRef: (node: SVGSVGElement | null) => void;
  containerRef: (node: HTMLElement | null) => void;
  spec: CanvasSpec;
  layoutControl: LayoutControl;
  contentDimensions: CanvasProps['contentDimensions'];
  seriesByQueryIndex: Map<number, TimeSeries>;
  paletteColors: string[];
  seriesByItemId?: Map<string, TimeSeries>;
  reverseSeriesByItemId?: Map<string, TimeSeries>;
}

function PanelSvg({
  svgRef,
  containerRef,
  spec,
  layoutControl,
  contentDimensions,
  seriesByQueryIndex,
  paletteColors,
  seriesByItemId,
  reverseSeriesByItemId,
}: PanelSvgProps): ReactElement {
  const { transform, isPanning, fitView, resetPan, zoomIn, zoomOut, canZoomIn, canZoomOut } = useZoomContext();

  // Resolve node sizes up front so both layers share one geometry: nodes render at their scaled
  // size and edges clip to that same scaled boundary. Scaling only widens/heightens a node, which
  // keeps it centered on its position.
  const sizedSpec = useMemo(() => {
    const steps = spec.nodeThresholdSizes;
    const specNodes = spec.nodes ?? [];
    if (!steps?.length || !specNodes.some((n) => n.sizeMode === 'threshold')) {
      return spec;
    }
    const nextNodes = specNodes.map((node) => {
      if (node.sizeMode !== 'threshold') {
        return node;
      }
      const series =
        seriesByItemId?.get(node.id) ??
        (node.queryIndex !== undefined ? seriesByQueryIndex.get(node.queryIndex) : undefined);
      const lastValue = series?.values[series.values.length - 1]?.[1];
      if (lastValue === null || lastValue === undefined) {
        return node;
      }
      const scale = scaleFromThresholds(lastValue, steps);
      if (scale === 1) {
        return node;
      }
      return Object.assign({}, node, { width: node.width * scale, height: node.height * scale });
    });
    return { ...spec, nodes: nextNodes };
  }, [spec, seriesByItemId, seriesByQueryIndex]);

  const nodes = useMemo(() => sizedSpec.nodes ?? [], [sizedSpec.nodes]);
  const backgrounds = useMemo(() => sizedSpec.backgrounds ?? [], [sizedSpec.backgrounds]);

  const width = contentDimensions?.width ?? 600;
  const height = contentDimensions?.height ?? 400;

  const fitToNodes = useCallback((): void => {
    const boundingBox = nodeBoundingBox(nodes);
    if (boundingBox) {
      fitView(boundingBox, width, height);
    }
  }, [fitView, nodes, width, height]);

  const handleDoubleClick = useCallback(
    (event: MouseEvent<SVGSVGElement>): void => {
      switch (resolveMouseShortcut(event, 'view')?.id) {
        case 'fitView':
          fitToNodes();
          return;
        case 'resetView':
          resetPan();
          return;
      }
    },
    [fitToNodes, resetPan],
  );

  const showLegend = spec.legend !== undefined && spec.thresholds !== undefined;
  const thresholds = spec.thresholds ?? EMPTY_THRESHOLDS;
  // Show a separate edge legend only when edges use their own color scheme; otherwise they share the
  // node colors and a single legend already describes both.
  const edgeThresholds = spec.edgeThresholds;
  const legendPosition = spec.legend?.position ?? 'bottom';
  const nodeLegendRows = (spec.thresholds?.steps?.length ?? 0) + 1;
  // Node and edge legends carry a title only when both are shown; a lone legend has none.
  const hasLegendTitles = edgeThresholds !== undefined;
  const nodeLegendHeight = legendHeight(nodeLegendRows, hasLegendTitles);
  const legendX = legendPosition === 'right' ? width - LEGEND_WIDTH - LEGEND_MARGIN : LEGEND_MARGIN;
  const legendY = legendPosition === 'right' ? LEGEND_MARGIN : height - nodeLegendHeight - LEGEND_MARGIN;
  // Place the edge legend beside the node legend on the bottom, or stacked below it on the right.
  const edgeLegendPos =
    legendPosition === 'right'
      ? { x: legendX, y: legendY + nodeLegendHeight + LEGEND_GAP }
      : { x: legendX + LEGEND_WIDTH + LEGEND_GAP, y: legendY };

  const svgStyle = useMemo(() => ({ ...SVG_STYLE_BASE, cursor: isPanning ? 'grabbing' : 'grab' }), [isPanning]);

  return (
    <div ref={containerRef} style={{ position: 'relative', width, height }}>
      <svg ref={svgRef} width={width} height={height} style={svgStyle} onDoubleClick={handleDoubleClick}>
        <GlobalBackgroundLayer backgrounds={backgrounds} width={width} height={height} />
        <g transform={transform.toString()}>
          <BackgroundLayer backgrounds={backgrounds} />
          {/* Edges are clipped to node boundaries, but they still cross node badges and captions,
            which extend past the node footprint; painting edges under the node layer keeps those
            on top where a passing edge would otherwise slice through them. */}
          <PanelEdgeLayer
            spec={sizedSpec}
            seriesByQueryIndex={seriesByQueryIndex}
            k={transform.k}
            paletteColors={paletteColors}
            seriesByItemId={seriesByItemId}
            reverseSeriesByItemId={reverseSeriesByItemId}
          />
          <PanelNodeLayer
            spec={sizedSpec}
            seriesByQueryIndex={seriesByQueryIndex}
            k={transform.k}
            paletteColors={paletteColors}
            seriesByItemId={seriesByItemId}
          />
        </g>

        {showLegend ? (
          <ThresholdLegend
            thresholds={thresholds}
            format={spec.format}
            paletteColors={paletteColors}
            position={{ x: legendX, y: legendY }}
            title={edgeThresholds ? 'Nodes' : undefined}
          />
        ) : null}
        {showLegend && edgeThresholds ? (
          <ThresholdLegend
            thresholds={edgeThresholds}
            format={spec.format}
            paletteColors={paletteColors}
            position={edgeLegendPos}
            title="Edges"
          />
        ) : null}
      </svg>
      <ZoomControls
        onZoomIn={zoomIn}
        onZoomOut={zoomOut}
        onFit={fitToNodes}
        onReset={resetPan}
        canZoomIn={canZoomIn}
        canZoomOut={canZoomOut}
        layoutControl={layoutControl}
      />
    </div>
  );
}

export function CanvasPanel(props: CanvasProps): ReactElement | null {
  const { queryResults, spec } = props;
  const chartsTheme = useChartsTheme();
  const paletteColors = chartsTheme.thresholds.palette;

  const seriesByQueryIndex = useMemo(() => {
    const map = new Map<number, TimeSeries>();
    queryResults.forEach((result, i) => {
      const first = result.data.series[0];
      if (first) {
        map.set(i, first);
      }
    });
    return map;
  }, [queryResults]);

  // Data-driven mode: derive nodes/edges from query results on every refresh.
  const generation = spec.graphGeneration;
  const generated = useMemo(
    () => (generation?.enabled ? buildGraphFromQueries(generation, queryResults, spec.nodeDefaultSize) : undefined),
    [generation, queryResults, spec.nodeDefaultSize],
  );

  // The viewer's layout choice: transient (like zoom/pan), never written to the dashboard spec.
  const [layoutOverride, setLayoutOverride] = useState<GraphLayoutKind | undefined>(undefined);
  const effectiveSpec = useGraphLayout(spec, generated, props.contentDimensions, layoutOverride);
  const layoutControl: LayoutControl = {
    // The menu checks the layout in effect; `undefined` is the manual graph's own positions (Preset).
    current: resolveLayoutKind(spec, generated, layoutOverride),
    // Highlight the button when the viewer has changed what the dashboard specifies.
    overridden: resolveLayoutKind(spec, generated, layoutOverride) !== resolveLayoutKind(spec, generated),
    // Preset exists only for a manual graph with no layout; otherwise there are no positions to return to.
    showPreset: generated === undefined && spec.layout?.kind === undefined,
    onChange: setLayoutOverride,
  };

  const {
    svgRef,
    containerRef,
    toCanvasPoint,
    transform,
    isPanning,
    fitView,
    resetPan,
    zoomIn,
    zoomOut,
    scale,
    canZoomIn,
    canZoomOut,
  } = useZoom({ interactionMode: 'view' });

  const zoomValue = useMemo(
    () => ({ toCanvasPoint, transform, isPanning, fitView, resetPan, zoomIn, zoomOut, scale, canZoomIn, canZoomOut }),
    [toCanvasPoint, transform, isPanning, fitView, resetPan, zoomIn, zoomOut, scale, canZoomIn, canZoomOut],
  );

  return (
    <ZoomProvider value={zoomValue}>
      <PanelSvg
        svgRef={svgRef}
        containerRef={containerRef}
        spec={effectiveSpec}
        layoutControl={layoutControl}
        contentDimensions={props.contentDimensions}
        seriesByQueryIndex={seriesByQueryIndex}
        paletteColors={paletteColors}
        seriesByItemId={generated?.seriesByItemId}
        reverseSeriesByItemId={generated?.reverseSeriesByItemId}
      />
    </ZoomProvider>
  );
}
