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

import type { Badge, ItemStatus, NodeSpec } from '../model';
import { measureTextWidth } from './measureText';

// Badges are drawn in node coordinates, so they zoom with the canvas like the caption they accompany.
export const BADGE_HEIGHT = 14;
export const BADGE_FONT_SIZE = 10;
const BADGE_PADDING = 4;
/** Space between neighbouring badges. */
const BADGE_GAP = 2;

/** Width of a badge showing `text`. */
export function badgeWidth(text: string): number {
  return measureTextWidth(text, 400, BADGE_FONT_SIZE, 'sans-serif') + BADGE_PADDING * 2;
}

/** Space between an icon node's circle and the things drawn inside and around it. */
export const ICON_RIM_GAP = 2;

/** The warning glyph's exclamation mark and its triangle, separately so the mark can be drawn in white. */
export const WARNING_MARK_PATH = 'M13 14H11V9H13M13 18H11V16H13';
export const WARNING_TRIANGLE_PATH = 'M1 21H23L12 2L1 21Z';

/** Status glyphs as MDI path data (24x24 viewBox, from mdi-material-ui): Information, Alert and Close. */
export const STATUS_GLYPH_PATHS: Partial<Record<ItemStatus, string>> = {
  info: 'M13.5,4A1.5,1.5 0 0,0 12,5.5A1.5,1.5 0 0,0 13.5,7A1.5,1.5 0 0,0 15,5.5A1.5,1.5 0 0,0 13.5,4M13.14,8.77C11.95,8.87 8.7,11.46 8.7,11.46C8.5,11.61 8.56,11.6 8.72,11.88C8.88,12.15 8.86,12.17 9.05,12.04C9.25,11.91 9.58,11.7 10.13,11.36C12.25,10 10.47,13.14 9.56,18.43C9.2,21.05 11.56,19.7 12.17,19.3C12.77,18.91 14.38,17.8 14.54,17.69C14.76,17.54 14.6,17.42 14.43,17.17C14.31,17 14.19,17.12 14.19,17.12C13.54,17.55 12.35,18.45 12.19,17.88C12,17.31 13.22,13.4 13.89,10.71C14,10.07 14.3,8.67 13.14,8.77Z',
  warning: `${WARNING_MARK_PATH}${WARNING_TRIANGLE_PATH}`,
  error:
    'M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z',
};

export interface PlacedBadge {
  badge: Badge;
  /** Keyed by what the badge shows plus its position, stable because a node's badge list never reorders between renders. */
  key: string;
  width: number;
  /** Top-left of the badge in node coordinates, relative to the node's centre. */
  origin: { x: number; y: number };
  /** Set on the status glyph badge, which draws a vector shape for this status instead of text. */
  glyph?: ItemStatus;
}

/**
 * Top-left of a `width` x BADGE_HEIGHT box placed at the node's top-left or bottom-right corner:
 * tucked inside the bounding box, or for an icon, which has no box of its own, centred on the circle
 * rim at 45°.
 */
function cornerOrigin(node: NodeSpec, width: number, corner: 'top-left' | 'bottom-right'): { x: number; y: number } {
  const sign = corner === 'top-left' ? -1 : 1;
  if (node.kind === 'icon') {
    const c = sign * (Math.min(node.width, node.height) / 2 + ICON_RIM_GAP) * Math.SQRT1_2;
    return { x: c - width / 2, y: c - BADGE_HEIGHT / 2 };
  }
  const x = (sign * node.width) / 2;
  const y = (sign * node.height) / 2;
  return corner === 'top-left' ? { x, y } : { x: x - width, y: y - BADGE_HEIGHT };
}

/**
 * Places a node's badges. Its own badges sit in a row on the bottom-right corner; a status other
 * than ok is additionally flagged with a glyph badge on the top-left corner.
 */
export function placeBadges(node: NodeSpec): PlacedBadge[] {
  const placed: PlacedBadge[] = [];
  const status = node.status;
  if (status && STATUS_GLYPH_PATHS[status]) {
    const width = BADGE_HEIGHT; // A round pill: as wide as it is tall.
    placed.push({
      badge: { text: '', status },
      key: `glyph:${status}`,
      width,
      origin: cornerOrigin(node, width, 'top-left'),
      glyph: status,
    });
  }

  const badges = node.badges ?? [];
  const widths = badges.map((badge) => badgeWidth(badge.text));
  const rowWidth = widths.reduce((sum, width) => sum + width, 0) + BADGE_GAP * Math.max(0, badges.length - 1);
  const row = cornerOrigin(node, rowWidth, 'bottom-right');
  let x = row.x;
  badges.forEach((badge, i) => {
    const width = widths[i]!;
    placed.push({ badge, key: `${badge.status ?? 'none'}:${badge.text}#${i}`, width, origin: { x, y: row.y } });
    x += width + BADGE_GAP;
  });
  return placed;
}
