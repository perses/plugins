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

import { arrowScaleForSegment, arrowTrim } from './EdgeLines';

// The arrowhead renders ARROW_SW_W (3.75) * strokeWidth user-units long: 7.5px at the default
// 2px stroke.
describe('arrowScaleForSegment', () => {
  it('keeps full size when the segment is longer than the arrowhead', () => {
    // strokeWidth 2 -> arrowhead 7.5; a 100px segment easily fits it.
    expect(arrowScaleForSegment(100, 2)).toBe(1);
  });

  it('keeps full size at exactly the arrowhead length', () => {
    expect(arrowScaleForSegment(7.5, 2)).toBe(1);
  });

  it('shrinks the arrowhead to fit a short clipped segment', () => {
    // Two 48px nodes 20px apart leave a 12px gap; an 8px stroke wants a 30px arrowhead.
    // Scale to 12/30 = 0.4 so the marker tip lands on the node boundary instead of overshooting.
    expect(arrowScaleForSegment(12, 8)).toBeCloseTo(0.4);
  });

  it('never returns a negative scale for a zero-length segment', () => {
    expect(arrowScaleForSegment(0, 8)).toBe(0);
  });

  it('is full size when stroke width is zero (no arrowhead to overshoot)', () => {
    expect(arrowScaleForSegment(10, 0)).toBe(1);
  });
});

const tipOffset = (length: number, strokeWidth: number): number => {
  // The line ends at length - trim and the scaled arrowhead extends forward from there.
  const trim = arrowTrim(length, strokeWidth);
  return length - trim + 3.75 * strokeWidth * arrowScaleForSegment(length, strokeWidth);
};

describe('arrowTrim', () => {
  it('trims a full arrowhead from a long segment', () => {
    expect(arrowTrim(100, 2)).toBe(7.5);
  });

  it('puts the tip on the segment end when the arrowhead is shrunk to fit', () => {
    // A 12px segment with a 2px stroke wants a 7.5px arrowhead, which fits...
    expect(tipOffset(12, 2)).toBeCloseTo(12);
    // ...but a 6px segment does not: the arrowhead shrinks and the line must still be trimmed.
    expect(arrowTrim(6, 2)).toBeGreaterThan(0);
    // At most the 0.5px of line kept under the arrowhead past the boundary.
    expect(tipOffset(6, 2)).toBeLessThanOrEqual(6.5);
  });

  it('never trims a segment to nothing, so the arrowhead keeps its direction', () => {
    expect(arrowTrim(0.2, 2)).toBe(0);
    expect(arrowTrim(3, 8)).toBeLessThan(3);
  });
});
