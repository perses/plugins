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

import { dateFormatOptionsWithTimeZone } from '@perses-dev/components';

const DAY_MS = 86400000;
const MONTH_MS = 2629440000;
const YEAR_MS = 31536000000;

function getDateFormatOptions(rangeMs: number): Intl.DateTimeFormatOptions {
  // more than 5 years
  if (rangeMs > YEAR_MS * 5) {
    return { year: 'numeric' };
  }

  // more than 2 years
  if (rangeMs > YEAR_MS * 2) {
    return { month: 'short', year: 'numeric' };
  }

  // between 6 months and 2 years
  if (rangeMs >= MONTH_MS * 6) {
    return { day: '2-digit', month: '2-digit', year: 'numeric' };
  }

  // between 10 days and 6 months
  if (rangeMs > DAY_MS * 10) {
    return { day: '2-digit', month: '2-digit' };
  }

  // between 2 and 10 days
  if (rangeMs > DAY_MS * 2) {
    return { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' };
  }

  return { hour: '2-digit', minute: '2-digit' };
}

/**
 * Creates an axis label formatter for the given time range, using the browser's locale by default
 * https://echarts.apache.org/en/option.html#xAxis.axisLabel.formatter
 */
export function getFormattedHeatmapAxisLabel(
  rangeMs: number,
  timeZone: string,
  locale?: string,
): (value: number) => string {
  const dateFormat = new Intl.DateTimeFormat(
    locale,
    dateFormatOptionsWithTimeZone(getDateFormatOptions(rangeMs), timeZone),
  );
  return (value) => dateFormat.format(new Date(Number(value)));
}
