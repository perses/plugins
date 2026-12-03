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

import { RE2JS } from 're2js';

import { getCachedRegex, matchesSeriesColor } from './series-color-matcher';

describe('getCachedRegex', () => {
  it('reuses a compiled regex', () => {
    const pattern = '^regex-cache-reuse$';
    const compiledRegex = getCachedRegex(pattern);
    expect(compiledRegex).toBeInstanceOf(RE2JS);
    expect(getCachedRegex(pattern)).toBe(compiledRegex);
  });

  it('caches invalid regexes', () => {
    const pattern = 'regex-cache-invalid-(';
    const compileSpy = vi.spyOn(RE2JS, 'compile');
    try {
      expect(getCachedRegex(pattern)).toBeNull();
      expect(getCachedRegex(pattern)).toBeNull();
      expect(compileSpy).toHaveBeenCalledExactlyOnceWith(pattern);
    } finally {
      compileSpy.mockRestore();
    }
  });

  it('does not swallow unexpected compilation errors', () => {
    const error = new Error('Unexpected compiler failure');
    const compileSpy = vi.spyOn(RE2JS, 'compile').mockImplementation(() => {
      throw error;
    });
    try {
      expect(() => getCachedRegex('regex-cache-unexpected-error')).toThrow(error);
    } finally {
      compileSpy.mockRestore();
    }
  });

  it('evicts old regexes when the cache is full', () => {
    const firstPattern = '^regex-cache-eviction-first$';
    const firstCompiledRegex = getCachedRegex(firstPattern);
    for (let i = 0; i < 100; i++) {
      getCachedRegex(`^regex-cache-eviction-${i}$`);
    }
    expect(getCachedRegex(firstPattern)).not.toBe(firstCompiledRegex);
  });
});

describe('matchesSeriesColor', () => {
  it.each(['^(a+)+$', '^(a|aa)+$', '^a+a+$'])('matches %s without catastrophic backtracking', (pattern) => {
    expect(getCachedRegex(pattern)).toBeInstanceOf(RE2JS);
    const seriesColor = { matcher: { type: 'name' as const, value: pattern, regex: true }, colorValue: '#fff' };
    const seriesName = 'a'.repeat(100_000);
    const start = performance.now();
    expect(matchesSeriesColor(seriesColor, seriesName)).toBe(true);
    expect(matchesSeriesColor(seriesColor, `${seriesName}!`)).toBe(false);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it.each(['a(?=b)', '(?<=a)b', '(a)\\1'])('rejects unsupported syntax: %s', (pattern) => {
    expect(getCachedRegex(pattern)).toBeNull();
    expect(
      matchesSeriesColor({ matcher: { type: 'name', value: pattern, regex: true }, colorValue: '#fff' }, 'aab'),
    ).toBe(false);
  });

  it('searches within the series name rather than requiring a full match', () => {
    expect(
      matchesSeriesColor(
        { matcher: { type: 'name', value: 'p9\\d', regex: true }, colorValue: '#fff' },
        'latency p95 ms',
      ),
    ).toBe(true);
  });

  it('matches an exact name', () => {
    expect(matchesSeriesColor({ matcher: { type: 'name', value: 'p99' }, colorValue: '#fff' }, 'p99')).toBe(true);
    expect(matchesSeriesColor({ matcher: { type: 'name', value: 'p99' }, colorValue: '#fff' }, 'p999')).toBe(false);
  });

  it('matches a name regex and treats an invalid pattern as no match', () => {
    expect(
      matchesSeriesColor({ matcher: { type: 'name', value: '^p9\\d', regex: true }, colorValue: '#fff' }, 'p95'),
    ).toBe(true);
    expect(matchesSeriesColor({ matcher: { type: 'name', value: '(', regex: true }, colorValue: '#fff' }, 'p95')).toBe(
      false,
    );
  });

  it('treats an empty regex value as no match', () => {
    expect(matchesSeriesColor({ matcher: { type: 'name', value: '', regex: true }, colorValue: '#fff' }, 'p95')).toBe(
      false,
    );
    expect(matchesSeriesColor({ matcher: { type: 'name', value: '', regex: true }, colorValue: '#fff' }, '')).toBe(
      false,
    );
  });

  it('matches a label value and is false when labels are absent', () => {
    expect(
      matchesSeriesColor({ matcher: { type: 'label', name: 'le', value: '0.5' }, colorValue: '#fff' }, 'any', {
        le: '0.5',
      }),
    ).toBe(true);
    expect(
      matchesSeriesColor({ matcher: { type: 'label', name: 'le', value: '0.5' }, colorValue: '#fff' }, 'any'),
    ).toBe(false);
  });
});
