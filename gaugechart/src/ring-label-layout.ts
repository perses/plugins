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

import { format } from 'echarts/core';

const MIN_FONT_SIZE = 8;
const TITLE_GAP = 3;
const SERIES_GAP = 6;

interface LabelText {
  detail: string;
  title?: string;
}

interface LabelStyle {
  offsetCenter: [number, number];
  fontSize: number;
  fontFamily: string;
  fontWeight: 'normal' | 'bold';
  lineHeight: number;
  padding: number;
  width: number;
  overflow: 'truncate';
}

interface LabelLayout {
  items: Array<{ detail: LabelStyle; title?: LabelStyle }>;
  halfWidth: number;
  halfHeight: number;
}

interface MeasuredLabel {
  text: string;
  height: number;
  kind: 'detail' | 'title';
  style: Pick<LabelStyle, 'fontSize' | 'fontFamily' | 'fontWeight' | 'lineHeight'>;
}

function measureLabel(text: string, fontSize: number, fontFamily: string, kind: MeasuredLabel['kind']): MeasuredLabel {
  const lineHeight = Math.ceil(fontSize * 1.2);
  return {
    text,
    height: lineHeight * text.split('\n').length,
    kind,
    style: { fontSize, fontFamily, fontWeight: kind === 'detail' ? 'bold' : 'normal', lineHeight },
  };
}

function fitLabel(label: MeasuredLabel, top: number, radius: number): LabelStyle | undefined {
  const { text, height, kind, style } = label;
  const edgeY = Math.max(Math.abs(top), Math.abs(top + height));
  if (edgeY >= radius) return;

  // Use the narrowest chord covered by the label, not the chord through its center.
  const chordWidth = Math.floor(2 * Math.sqrt(radius ** 2 - edgeY ** 2));
  const font = `${style.fontWeight} ${style.fontSize}px ${style.fontFamily}`;
  // ECharts reserves one pixel when truncating. Only titles may be shortened.
  const fullWidth = Math.ceil(format.getTextRect(text, font).width) + 1;
  const minWidth =
    kind === 'detail' ? fullWidth : Math.min(fullWidth, Math.ceil(format.getTextRect('...', font).width) + 1);
  if (chordWidth < minWidth) return;

  return {
    ...style,
    offsetCenter: [0, top + height / 2],
    padding: 0,
    width: Math.min(fullWidth, chordWidth),
    overflow: 'truncate',
  };
}

function tryLayout(
  text: LabelText[],
  radius: number,
  valueSize: number,
  titleSize: number,
  fontFamily: string,
): LabelLayout | undefined {
  const blocks = text.map(({ detail, title }) => ({
    detail: measureLabel(detail, valueSize, fontFamily, 'detail'),
    title: title ? measureLabel(title, titleSize, fontFamily, 'title') : undefined,
  }));
  const height = blocks.reduce(
    (sum, { detail, title }) => sum + SERIES_GAP + detail.height + (title ? TITLE_GAP + title.height : 0),
    -SERIES_GAP,
  );
  const halfHeight = height / 2;
  if (halfHeight >= radius) return;

  const items: LabelLayout['items'] = [];
  let halfWidth = 0;
  let top = -halfHeight;
  for (const block of blocks) {
    const detail = fitLabel(block.detail, top, radius);
    if (!detail) return;
    top += block.detail.height;

    let title: LabelStyle | undefined;
    if (block.title) {
      title = fitLabel(block.title, top + TITLE_GAP, radius);
      if (!title) return;
      top += TITLE_GAP + block.title.height;
    }
    items.push({ detail, title });
    halfWidth = Math.max(halfWidth, detail.width / 2, (title?.width ?? 0) / 2);
    top += SERIES_GAP;
  }
  return { items, halfWidth, halfHeight };
}

const EMPTY_LAYOUT: LabelLayout = { items: [], halfWidth: 0, halfHeight: 0 };

function findFittingLayout(
  text: LabelText[],
  hollowRadius: number,
  valueSize: number,
  titleSize: number,
  fontFamily: string,
): LabelLayout | undefined {
  // Leave a pixel between the text box and the inner edge of the ring.
  const radius = hollowRadius - 1;
  for (let scale = 10; scale >= 0; scale--) {
    const valuePx = Math.max(MIN_FONT_SIZE, Math.round((valueSize * scale) / 10));
    const titlePx = Math.max(MIN_FONT_SIZE, Math.round((titleSize * scale) / 10));
    const layout = tryLayout(text, radius, valuePx, titlePx, fontFamily);
    if (layout) return layout;
    if (valuePx === MIN_FONT_SIZE && titlePx === MIN_FONT_SIZE) break;
  }
  return undefined;
}

export function getStackLabelLayout(
  text: LabelText,
  hollowRadius: number,
  valueSize: number,
  titleSize: number,
  fontFamily: string,
): LabelLayout {
  if (text.title) {
    const layout = findFittingLayout([text], hollowRadius, valueSize, titleSize, fontFamily);
    if (layout) return layout;
  }
  return (
    findFittingLayout([{ detail: text.detail }], hollowRadius, valueSize, MIN_FONT_SIZE, fontFamily) ?? EMPTY_LAYOUT
  );
}

export function getConcentricLabelLayout(
  text: LabelText[],
  hollowRadius: number,
  valueSize: number,
  titleSize: number,
  fontFamily: string,
): LabelLayout {
  for (let count = text.length; count > 0; count--) {
    const layout = findFittingLayout(text.slice(0, count), hollowRadius, valueSize, titleSize, fontFamily);
    if (layout) return layout;
  }
  return EMPTY_LAYOUT;
}
