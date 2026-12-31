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

// Some ICU versions put a narrow no-break space before AM/PM.
function format(rangeMs: number, timeZone: string, locale: string): string {
  return getFormattedHeatmapAxisLabel(rangeMs, timeZone, locale)(TIMESTAMP).replace(/\s/g, ' ');
}

describe('getFormattedHeatmapAxisLabel', () => {
  it.each([
    ['1 day', 1, '10:45 PM', '22:45'],
    ['2 days', 2, '10:45 PM', '22:45'],
    ['5 days', 5, '06/15, 10:45 PM', '15.06., 22:45'],
    ['30 days', 30, '06/15', '15.06.'],
    ['200 days', 200, '06/15/2026', '15.06.2026'],
    ['1 year', 365, '06/15/2026', '15.06.2026'],
    ['3 years', 1095, 'Jun 2026', 'Juni 2026'],
    ['6 years', 2190, '2026', '2026'],
  ])('formats labels for a %s range', (_, days, enUS, de) => {
    expect(format(days * DAY_MS, 'UTC', 'en-US')).toBe(enUS);
    expect(format(days * DAY_MS, 'UTC', 'de-DE')).toBe(de);
  });

  it('formats labels in the given time zone', () => {
    expect(format(DAY_MS, 'Asia/Tokyo', 'en-US')).toBe('07:45 AM');
    expect(format(DAY_MS, 'Asia/Tokyo', 'de-DE')).toBe('07:45');
  });

  it("uses the browser's locale by default", () => {
    const expected = new Intl.DateTimeFormat(undefined, { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
    expect(getFormattedHeatmapAxisLabel(30 * DAY_MS, 'UTC')(TIMESTAMP)).toBe(expected.format(TIMESTAMP));
  });
});
