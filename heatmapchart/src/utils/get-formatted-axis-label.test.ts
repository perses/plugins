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

import { getFormattedHeatmapAxisLabel } from './get-formatted-axis-label';

const DAY_MS = 86400000;
const TIMESTAMP = Date.UTC(2026, 5, 15, 22, 45);

describe('getFormattedHeatmapAxisLabel', () => {
  it.each([
    ['1 day', 1, '22:45'],
    ['5 days', 5, '15.06 22:45'],
    ['30 days', 30, '15.06'],
    ['200 days', 200, '15.06.2026'],
    ['1 year', 365, '15.06.2026'],
    ['3 years', 3 * 365, 'Jun 2026'],
    ['6 years', 6 * 365, '2026'],
  ])('formats labels for a %s range', (_, days, expected) => {
    expect(getFormattedHeatmapAxisLabel(days * DAY_MS, 'UTC')(TIMESTAMP)).toBe(expected);
  });

  it('formats labels in the given time zone', () => {
    expect(getFormattedHeatmapAxisLabel(DAY_MS, 'Asia/Tokyo')(TIMESTAMP)).toBe('07:45');
  });
});
