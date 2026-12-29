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

import { darken, lighten, useTheme } from '@mui/material';
import type { ReactElement, SVGProps } from 'react';

import { useCanvasTheme } from '../../hooks/useCanvasTheme';
import type { NodeSpec } from '../../model';
import { ICON_RIM_GAP } from '../../utils/badgePlacement';
import { ICON_PATHS } from '../../utils/icons';
import { labelAttrs } from '../../utils/labelPosition';

const NO_INTERACTION_STYLE = { pointerEvents: 'none', userSelect: 'none' } as const;
const NO_POINTER_EVENTS_STYLE = { pointerEvents: 'none' } as const;

// Shade the fill to derive a thin border that gives the node a bit of shape: darken in light mode,
// lighten in dark mode, so the outline always has contrast against the fill.
const BORDER_SHADE = 0.35;

export interface IconNodeProps {
  node: NodeSpec;
  displayLabel: string | undefined;
  defaultFill: string;
  fillOverride: string | undefined;
  rectProps?: SVGProps<SVGRectElement>;
}

export function IconNode({ node, displayLabel, defaultFill, fillOverride, rectProps }: IconNodeProps): ReactElement {
  const theme = useTheme();
  const canvasTheme = useCanvasTheme();
  const { width, height } = node;
  const halfW = width / 2;
  const halfH = height / 2;
  const iconPath = node.icon ? ICON_PATHS[node.icon] : undefined;
  const lAttrs = labelAttrs(halfW, halfH, node.labelPosition, node.labelPadding);
  // The node is drawn as a circle — the badges and hit area treat it as one — so the icon sits
  // inside that circle, its square glyph inset so its corners clear the rim. The circle is left
  // uncolored when there is a glyph: the glyph carries the fill color, and a disc behind it would
  // turn every icon node into the same colored blob.
  // A node with no status or badges renders exactly as it did before they existed: a full-size
  // glyph, or a plain filled ellipse, so existing dashboards do not change.
  const decorated = node.status !== undefined || !!node.badges?.length;
  const iconRadius = Math.min(halfW, halfH) - ICON_RIM_GAP;
  const iconSize = iconRadius * Math.SQRT2;
  const iconColor = fillOverride ?? defaultFill;
  // A data-reported status colours the circle, flagging the node at a glance; without one, the
  // border is shaded from the fill as before.
  const fallbackBorder = (): string => {
    try {
      return theme.palette.mode === 'dark' ? lighten(iconColor, BORDER_SHADE) : darken(iconColor, BORDER_SHADE);
    } catch {
      // lighten/darken throw on non-color strings (e.g. 'currentColor'); fall back to the fill.
      return iconColor;
    }
  };
  const borderColor = node.status ? canvasTheme.status[node.status] : fallbackBorder();

  return (
    <>
      <rect
        x={-halfW}
        y={-halfH}
        width={width}
        height={height}
        fill="transparent"
        stroke="transparent"
        {...rectProps}
      />
      {decorated || !iconPath ? (
        <ellipse
          rx={halfW}
          ry={halfH}
          fill={iconPath ? 'none' : iconColor}
          stroke={borderColor}
          strokeWidth={1.5}
          style={NO_POINTER_EVENTS_STYLE}
        />
      ) : null}
      {iconPath ? (
        <g
          transform={
            decorated
              ? `translate(${-iconSize / 2},${-iconSize / 2}) scale(${iconSize / 24})`
              : `translate(${-halfW},${-halfH}) scale(${Math.min(width, height) / 24})`
          }
          style={NO_POINTER_EVENTS_STYLE}
        >
          <path d={iconPath} fill={iconColor} />
        </g>
      ) : null}
      {displayLabel ? (
        <text
          x={lAttrs.x}
          y={lAttrs.y}
          textAnchor={lAttrs.textAnchor}
          dominantBaseline={lAttrs.dominantBaseline}
          fontSize={decorated ? 16 : undefined}
          fill="currentColor"
          style={NO_INTERACTION_STYLE}
        >
          {displayLabel}
        </text>
      ) : null}
    </>
  );
}
