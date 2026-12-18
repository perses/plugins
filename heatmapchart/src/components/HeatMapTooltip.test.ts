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

import { createTheme } from '@mui/material';
import { formatWithTimeZone } from '@perses-dev/components';

import { generateTooltipHTML } from './HeatMapTooltip';

it('formats the tooltip date and time in the user time zone', () => {
  const html = generateTooltipHTML({
    data: [0, 1, 2, 5],
    label: '5',
    marker: '',
    xAxisCategories: [Date.UTC(2026, 5, 15, 22, 45)],
    theme: createTheme(),
    formatWithUserTimeZone: (date, formatString) => formatWithTimeZone(date, formatString, 'Asia/Tokyo'),
  });

  expect(html).toContain('Jun 16, 2026 - 07:45:00');
});
