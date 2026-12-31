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

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

function isDigit(character: string): boolean {
  return character >= '0' && character <= '9';
}

function findStringEnd(text: string, start: number): number {
  let index = start + 1;
  while (index < text.length) {
    const character = text.charAt(index);
    if (character === '\\') {
      index += 2;
      continue;
    }
    if (character === '"') {
      return index + 1;
    }
    index++;
  }
  return text.length;
}

function quoteLargeIntegers(text: string): string {
  let output = '';
  let index = 0;
  while (index < text.length) {
    const character = text.charAt(index);
    if (character === '"') {
      const end = findStringEnd(text, index);
      output += text.slice(index, end);
      index = end;
      continue;
    }
    if (character === '-' || isDigit(character)) {
      const start = index;
      let end = index;
      if (text.charAt(end) === '-') {
        end++;
      }
      const digitsStart = end;
      while (end < text.length && isDigit(text.charAt(end))) {
        end++;
      }
      if (end === digitsStart) {
        output += character;
        index++;
        continue;
      }
      let isInteger = true;
      if (text.charAt(end) === '.') {
        isInteger = false;
        end++;
        while (end < text.length && isDigit(text.charAt(end))) {
          end++;
        }
      }
      if (text.charAt(end) === 'e' || text.charAt(end) === 'E') {
        isInteger = false;
        end++;
        if (text.charAt(end) === '+' || text.charAt(end) === '-') {
          end++;
        }
        while (end < text.length && isDigit(text.charAt(end))) {
          end++;
        }
      }
      const token = text.slice(start, end);
      if (isInteger) {
        const value = BigInt(token);
        output += value > MAX_SAFE_BIGINT || value < MIN_SAFE_BIGINT ? `"${token}"` : token;
      } else {
        output += token;
      }
      index = end;
      continue;
    }
    output += character;
    index++;
  }
  return output;
}

/**
 * parseJsonPreservingLargeIntegers parses JSON while keeping integers outside JavaScript's safe range as strings.
 * IoTDB returns timestamps (and some integer fields) as JSON numbers; nanosecond timestamps exceed
 * Number.MAX_SAFE_INTEGER and would lose their low digits with JSON.parse.
 */
export function parseJsonPreservingLargeIntegers(text: string): unknown {
  return JSON.parse(quoteLargeIntegers(text)) as unknown;
}
