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

import type { Labels } from '@perses-dev/spec';
import { RE2JS, RE2JSSyntaxException } from 're2js';

import type { SeriesColor } from '../time-series-chart-model';

const MAX_REGEX_CACHE_SIZE = 100;
const regexCache = new Map<string, RE2JS | null>();

export function getCachedRegex(pattern: string): RE2JS | null {
  if (regexCache.has(pattern)) {
    return regexCache.get(pattern) ?? null;
  }

  let re: RE2JS | null;
  try {
    re = RE2JS.compile(pattern);
  } catch (error) {
    if (!(error instanceof RE2JSSyntaxException)) {
      throw error;
    }
    re = null;
  }
  regexCache.set(pattern, re);
  if (regexCache.size > MAX_REGEX_CACHE_SIZE) {
    const oldestCachedPattern = regexCache.keys().next().value;
    if (oldestCachedPattern !== undefined) {
      regexCache.delete(oldestCachedPattern);
    }
  }
  return re;
}

/**
 * Tests whether a single series color entry matches a series. Name matchers
 * compare against the display name (exact, or using linear-time RE2 matching
 * when `regex` is set); label matchers compare an exact label value. Invalid
 * or unsupported expressions never match rather than throwing during render.
 */
export function matchesSeriesColor(seriesColor: SeriesColor, seriesName: string, labels?: Labels): boolean {
  const { matcher } = seriesColor;
  if (matcher.type === 'name') {
    if (matcher.regex) {
      if (!matcher.value) return false;
      const re = getCachedRegex(matcher.value);
      return re !== null && re.test(seriesName);
    }
    return matcher.value === seriesName;
  }
  return labels?.[matcher.name] === matcher.value;
}
