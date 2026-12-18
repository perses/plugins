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

import { useCanvasTheme } from '../../hooks/useCanvasTheme';
import type { NodeSpec } from '../../model';
import {
  BADGE_FONT_SIZE,
  BADGE_HEIGHT,
  placeBadges,
  STATUS_GLYPH_PATHS,
  WARNING_MARK_PATH,
  WARNING_TRIANGLE_PATH,
} from '../../utils/badgePlacement';

const NO_INTERACTION_STYLE = {
  pointerEvents: 'none',
  userSelect: 'none',
} as const;

export interface NodeDecorationsProps {
  node: NodeSpec;
}

/**
 * Badges drawn over a node, including the status glyph badge a severity generates. Purely
 * presentational: clicks belong to the node underneath.
 */
export function NodeDecorations({ node }: NodeDecorationsProps): ReactElement | null {
  const theme = useCanvasTheme();
  const { badges, status } = node;
  if (!status && !badges?.length) {
    return null;
  }

  const height = BADGE_HEIGHT;

  return (
    // The status already forms part of the node's accessible name and badges are decorative
    // repetition of it, so none of this needs to be announced on its own account.
    <g style={NO_INTERACTION_STYLE} aria-hidden>
      {placeBadges(node).map(({ badge, key, width, origin, glyph }) => {
        const fill = badge.status ? theme.status[badge.status] : theme.background;
        // A badge with no status is filled with the panel's own colour, so it needs a contrasting
        // outline to read as a badge at all; a status badge gets a halo in the panel colour instead.
        const badgeOutline = badge.status ? theme.nodeStroke : theme.text;
        const textColor = theme.contrastText(fill);
        // The warning triangle is already a badge shape of its own, so it is drawn directly in the
        // status colour, filling the badge box, with no pill behind it.
        const bare = glyph === 'warning';
        const glyphSize = bare ? height : height * 0.8;
        return (
          <g key={key} transform={`translate(${origin.x},${origin.y})`}>
            {bare ? null : (
              <rect width={width} height={height} rx={height / 2} fill={fill} stroke={badgeOutline} strokeWidth={1} />
            )}
            {glyph ? (
              // A nested <svg> scales the 24x24 icon into a box centred in the badge box.
              <svg
                data-status-glyph={glyph}
                x={(width - glyphSize) / 2}
                y={(height - glyphSize) / 2}
                width={glyphSize}
                height={glyphSize}
                viewBox="0 0 24 24"
              >
                {bare ? (
                  <>
                    <path d={WARNING_TRIANGLE_PATH} fill={fill} />
                    <path d={WARNING_MARK_PATH} fill={textColor} />
                  </>
                ) : (
                  <path d={STATUS_GLYPH_PATHS[glyph]} fill={textColor} />
                )}
              </svg>
            ) : (
              // dy shifts the baseline down 0.35em, the optical centre for digit text.
              <text
                x={width / 2}
                y={height / 2}
                dy="0.35em"
                textAnchor="middle"
                fontSize={BADGE_FONT_SIZE}
                fill={textColor}
              >
                {badge.text}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
