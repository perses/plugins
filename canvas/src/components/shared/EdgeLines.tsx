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

import type { ReactElement } from 'react';
import React from 'react';

import type { Line, Point } from '../../model';
import { midpoint } from '../../utils/edgeUtils';

interface EdgeGeometry {
  fwd: Line;
  bwd: Line | null;
  /** Arrowhead length scale in [0, 1] per direction, shrunk so a short segment's marker still fits. */
  fwdArrowScale: number;
  bwdArrowScale: number;
}

function shortenEnd(line: Line, amount: number): Line {
  const dx = line.end.x - line.start.x;
  const dy = line.end.y - line.start.y;
  const len = Math.hypot(dx, dy);
  if (len <= amount) return line;
  const t = (len - amount) / len;
  return {
    start: line.start,
    end: { x: line.start.x + dx * t, y: line.start.y + dy * t },
  };
}

function lineLength(line: Line): number {
  return Math.hypot(line.end.x - line.start.x, line.end.y - line.start.y);
}

/**
 * The arrowhead renders `ARROW_SW_W * strokeWidth` user-units long (markerUnits="strokeWidth").
 * When the (already node-clipped) directional segment is shorter than that, the full-size marker
 * would overshoot past the segment into the node. Return a scale in (0, 1] that shrinks the marker
 * to fit the available length so its tip still lands on the node boundary.
 */
export function arrowScaleForSegment(segmentLength: number, strokeWidth: number): number {
  const arrowLength = ARROW_SW_W * strokeWidth;
  if (arrowLength <= 0 || segmentLength >= arrowLength) {
    return 1;
  }
  return Math.max(0, segmentLength / arrowLength);
}

/** Line left under a fully shrunk arrowhead, so the marker still has a direction to orient along. */
const MIN_LINE_LENGTH = 0.5;

/**
 * How far to trim a segment's end so the arrowhead (scaled to fit) ends exactly on its tip. A
 * segment too short for a full arrowhead is trimmed by the scaled arrowhead's length, not left
 * whole: left whole, the marker would be drawn past the node boundary.
 */
export function arrowTrim(segmentLength: number, strokeWidth: number): number {
  const arrowLength = ARROW_SW_W * strokeWidth * arrowScaleForSegment(segmentLength, strokeWidth);
  return Math.min(arrowLength, Math.max(segmentLength - MIN_LINE_LENGTH, 0));
}

function computeEdgeGeometry(
  pts: Line,
  bidirectional: boolean,
  fwdStrokeWidth: number,
  bwdStrokeWidth: number,
): EdgeGeometry {
  if (!bidirectional) {
    const fwd = shortenEnd(pts, arrowTrim(lineLength(pts), fwdStrokeWidth));
    return {
      fwd,
      bwd: null,
      fwdArrowScale: arrowScaleForSegment(lineLength(pts), fwdStrokeWidth),
      bwdArrowScale: 1,
    };
  }
  const mid = midpoint(pts);
  const fwdFull = { start: pts.start, end: mid };
  const bwdFull = { start: pts.end, end: mid };
  return {
    fwd: shortenEnd(fwdFull, arrowTrim(lineLength(fwdFull), fwdStrokeWidth)),
    bwd: shortenEnd(bwdFull, arrowTrim(lineLength(bwdFull), bwdStrokeWidth)),
    fwdArrowScale: arrowScaleForSegment(lineLength(fwdFull), fwdStrokeWidth),
    bwdArrowScale: arrowScaleForSegment(lineLength(bwdFull), bwdStrokeWidth),
  };
}

const ARROW_SW_W = 3.75;
const ARROW_SW_H = 2.625;

export interface LineStyle {
  stroke: string;
  strokeWidth: number;
  strokeOpacity?: number;
}

function markerId(nsPrefix: string, direction: 'fwd' | 'bwd'): string {
  return `${nsPrefix}-arrow-${direction}`;
}

interface EdgeArrowMarkerProps {
  nsPrefix: string;
  direction: 'fwd' | 'bwd';
  fill: string;
  /** Shrinks the marker so a short, node-clipped segment's arrowhead does not overshoot the node. */
  scale?: number;
}

function EdgeArrowMarker({ nsPrefix, direction, fill, scale = 1 }: EdgeArrowMarkerProps): ReactElement {
  const w = ARROW_SW_W * scale;
  const h = ARROW_SW_H * scale;
  return (
    <marker
      id={markerId(nsPrefix, direction)}
      markerWidth={w}
      markerHeight={h}
      refY={h / 2}
      orient="auto"
      markerUnits="strokeWidth"
    >
      <path d={`M0,0 L0,${h} L${w},${h / 2} z`} fill={fill} />
    </marker>
  );
}

interface EdgeLinesProps {
  pts: Line;
  bidirectional: boolean;
  nsPrefix: string;
  fwdStyle: LineStyle;
  bwdStyle?: LineStyle;
  lineProps?: React.SVGProps<SVGLineElement>;
}

export function EdgeLines({
  pts,
  bidirectional,
  nsPrefix,
  fwdStyle,
  bwdStyle,
  lineProps,
}: EdgeLinesProps): ReactElement {
  const resolvedBwdStyle = bwdStyle ?? fwdStyle;
  const { fwd, bwd, fwdArrowScale, bwdArrowScale } = computeEdgeGeometry(
    pts,
    bidirectional,
    fwdStyle.strokeWidth,
    resolvedBwdStyle.strokeWidth,
  );

  return (
    <>
      <defs>
        <EdgeArrowMarker nsPrefix={nsPrefix} direction="fwd" fill={fwdStyle.stroke} scale={fwdArrowScale} />
        {bwd ? (
          <EdgeArrowMarker nsPrefix={nsPrefix} direction="bwd" fill={resolvedBwdStyle.stroke} scale={bwdArrowScale} />
        ) : null}
      </defs>
      <line
        x1={fwd.start.x}
        y1={fwd.start.y}
        x2={fwd.end.x}
        y2={fwd.end.y}
        stroke={fwdStyle.stroke}
        strokeWidth={fwdStyle.strokeWidth}
        strokeOpacity={fwdStyle.strokeOpacity}
        markerEnd={`url(#${markerId(nsPrefix, 'fwd')})`}
        {...lineProps}
      />
      {bwd ? (
        <line
          x1={bwd.start.x}
          y1={bwd.start.y}
          x2={bwd.end.x}
          y2={bwd.end.y}
          stroke={resolvedBwdStyle.stroke}
          strokeWidth={resolvedBwdStyle.strokeWidth}
          strokeOpacity={resolvedBwdStyle.strokeOpacity}
          markerEnd={`url(#${markerId(nsPrefix, 'bwd')})`}
          {...lineProps}
        />
      ) : null}
    </>
  );
}

export function edgeLabelPoints(
  pts: Line,
  bidirectional: boolean,
  fwdStrokeWidth: number,
  bwdStrokeWidth: number,
): { fwd: Point; bwd: Point | null } {
  const { fwd, bwd } = computeEdgeGeometry(pts, bidirectional, fwdStrokeWidth, bwdStrokeWidth);
  return { fwd: midpoint(fwd), bwd: bwd ? midpoint(bwd) : null };
}
