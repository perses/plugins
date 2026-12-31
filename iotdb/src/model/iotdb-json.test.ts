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

import { parseJsonPreservingLargeIntegers } from './iotdb-json';

describe('parseJsonPreservingLargeIntegers', () => {
  it('keeps integers outside the safe range as strings', () => {
    const parsed = parseJsonPreservingLargeIntegers(
      '{"timestamp":1700000000000000000,"small":42,"decimal":1.5,"exponent":1e3}',
    ) as Record<string, unknown>;

    expect(parsed).toEqual({
      timestamp: '1700000000000000000',
      small: 42,
      decimal: 1.5,
      exponent: 1000,
    });
  });

  it('does not change numbers inside strings, including escaped quotes', () => {
    const parsed = parseJsonPreservingLargeIntegers(
      `{"text":"say \\"12345678901234567890\\"","plain":"12345678901234567890"}`,
    ) as Record<string, unknown>;

    expect(parsed).toEqual({
      text: 'say "12345678901234567890"',
      plain: '12345678901234567890',
    });
  });

  it('keeps negative integers outside the safe range as strings', () => {
    const parsed = parseJsonPreservingLargeIntegers('{"value":-9223372036854775808}') as Record<string, unknown>;

    expect(parsed).toEqual({ value: '-9223372036854775808' });
  });

  it('throws on invalid JSON', () => {
    expect(() => parseJsonPreservingLargeIntegers('{"value":')).toThrow();
  });
});
