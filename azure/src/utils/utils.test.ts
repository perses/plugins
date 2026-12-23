// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// https://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import type { VariableStateMap } from '@perses-dev/plugin-system';

import {
  parseInteger,
  parseNumber,
  replaceArrayVariablesAndSplit,
  replaceOptionalMultilineVariable,
  replaceVariablesAndSplit,
} from './utils';

const variableState: VariableStateMap = {
  name: { value: 'foo', loading: false },
  multi: { value: 'a,b', loading: false },
  empty: { value: '', loading: false },
};

describe('parseNumber', () => {
  it.each([
    ['42', 42],
    ['-7', -7],
    ['0', 0],
    ['3.5', 3.5],
    ['  3.5  ', 3.5],
  ])('parses "%j" as %d', (input, expected) => {
    expect(parseNumber(input)).toBe(expected);
  });

  it.each([undefined, '', '   ', 'abc', '12px'])('returns undefined for unparsable input "%j"', (input) => {
    expect(parseNumber(input)).toBeUndefined();
  });
});

describe('parseInteger', () => {
  it.each([
    ['42', 42],
    ['-7', -7],
    ['0', 0],
    ['3.5', 3],
    ['  3.5  ', 3],
  ])('parses "%j" as %d', (input, expected) => {
    expect(parseInteger(input)).toBe(expected);
  });

  it.each([[undefined], [''], ['   '], ['abc'], ['12px']])('returns undefined for unparsable input "%j"', (input) => {
    expect(parseInteger(input)).toBeUndefined();
  });

  it('throws on non-integers when requested', () => {
    expect(() => parseInteger('3.5', true)).toThrow('Value is not an integer: 3.5');
  });
});

describe('replaceOptionalMultilineVariable', () => {
  it('replaces variables', () => {
    expect(replaceOptionalMultilineVariable('hello $name', variableState)).toBe('hello foo');
  });

  it('squishes multiline values into a single line', () => {
    expect(replaceOptionalMultilineVariable('a\nb', variableState)).toBe('a b');
  });

  it('returns undefined for undefined, empty, or empty-result values', () => {
    expect(replaceOptionalMultilineVariable(undefined, variableState)).toBeUndefined();
    expect(replaceOptionalMultilineVariable('', variableState)).toBeUndefined();
    expect(replaceOptionalMultilineVariable('$empty', variableState)).toBeUndefined();
  });
});

describe('replaceVariablesAndSplit', () => {
  it('splits on commas and newlines, trimming and dropping empty entries', () => {
    expect(replaceVariablesAndSplit(' a, b\nc,, \n', variableState)).toEqual(['a', 'b', 'c']);
  });

  it('splits values produced by variable replacement', () => {
    expect(replaceVariablesAndSplit('$multi,$name', variableState)).toEqual(['a', 'b', 'foo']);
  });
});

describe('replaceArrayVariablesAndSplit', () => {
  it('flattens the split results of every entry', () => {
    expect(replaceArrayVariablesAndSplit(['$multi', 'c\nd', ''], variableState)).toEqual(['a', 'b', 'c', 'd']);
  });
});
