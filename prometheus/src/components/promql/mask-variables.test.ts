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

import { hasComment, maskVariables } from './mask-variables';

const VALUES: Record<string, string> = {
  $job: 'api',
  '${job:regex}': '(api)',
  $window: '1h30m',
  $limit: '5',
  $time: '1700000000',
};
const resolve = (reference: string): string => VALUES[reference] ?? reference;

describe('maskVariables', () => {
  it.each([
    ['rate(foo{job="$job"}[$window])', 'rate(foo{job="var100"}[101ms])'],
    ['topk($limit, foo{job=~"${job:regex}"})', 'topk(100, foo{job=~"var101"})'],
    ['job:foo:rate$window', 'job:foo:rate100ms'],
    ['sum by ($unknown) ($job)', 'sum by (var100) (var101)'],
    ['foo{job="$job"} / bar{job="$job"}', 'foo{job="var100"} / bar{job="var100"}'],
    ['foo > 100 and foo < $limit', 'foo > 100 and foo < 101'],
    ['up', 'up'],
  ])('masks %s and restores it', (query, expected) => {
    const { query: masked, unmask } = maskVariables(query, resolve);
    expect(masked).toBe(expected);
    expect(unmask(masked)).toBe(query);
  });

  it('restores the variables when the formatting moves them', () => {
    const { unmask } = maskVariables('sum(rate(foo{b="$job",a="$limit"}[$window]))', resolve);
    expect(unmask('sum(\n  rate(foo{a="101",b="var100"}[102ms])\n)')).toBe(
      'sum(\n  rate(foo{a="$limit",b="$job"}[$window])\n)',
    );
  });

  it.each([
    ['is printed differently', 'foo[$limit]', 'foo[1m40s]'],
    ['gets decimals', 'foo @ $time', 'foo @ 100.000'],
    ['is lost', 'foo + $job', 'foo'],
  ])('throws when a variable %s', (_, query, formatted) => {
    const { unmask } = maskVariables(query, resolve);
    expect(() => unmask(formatted)).toThrow(/can't be kept as is/);
  });
});

describe('hasComment', () => {
  it.each([
    ['up # comment', true],
    ['# comment\nup', true],
    ['up{a="#"}', false],
    ["up{a='#', b=`#`}", false],
    ['up{a="\\"#"}', false],
    ['up{a="b"} # it\'s "quoted"', true],
  ])('%s => %s', (query, expected) => {
    expect(hasComment(query)).toBe(expected);
  });
});
