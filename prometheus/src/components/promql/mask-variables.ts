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

// $name, ${name} and ${name:format}
const VARIABLE_REFERENCE = /\$(?:\w+|\{\w+[^}]*\})/g;
const DURATION = /^(\d+(ms|[smhdwy]))+$/;
const STRING_LITERAL = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`/g;

export interface MaskedQuery {
  query: string;
  /** Puts the variables back. Throws if one of them did not come through the formatting unchanged. */
  unmask: (formatted: string) => string;
}

export function hasComment(query: string): boolean {
  return query.replace(STRING_LITERAL, '').includes('#');
}

/**
 * Replaces each variable of a PromQL query by a unique token that is valid PromQL, so that the query can be parsed
 * without losing track of its variables.
 *
 * @param query The PromQL expression, with its variables
 * @param resolve Gives the current value of a variable reference. It is only used to pick the kind of token: a number, a
 *   duration or an identifier.
 */
export function maskVariables(query: string, resolve: (reference: string) => string): MaskedQuery {
  const tokens = new Map<string, string>();
  // From 100 to 999, "<id>ms" is printed as is. A longer duration would be split, e.g. 1001ms => 1s1ms
  let id = 100;

  const masked = query.replace(VARIABLE_REFERENCE, (reference) => {
    let token = tokens.get(reference);
    if (token === undefined) {
      while (query.includes(String(id))) id++;
      const value = resolve(reference).trim();
      if (value !== '' && Number.isFinite(Number(value))) {
        token = String(id);
      } else if (DURATION.test(value)) {
        token = `${id}ms`;
      } else {
        token = `var${id}`;
      }
      id++;
      tokens.set(reference, token);
    }
    return token;
  });

  return {
    query: masked,
    unmask: (formatted): string => {
      let result = formatted;
      for (const [reference, token] of tokens) {
        // A number can be printed differently (e.g. "@ 100" => "@ 100.000"), it can't be put back in that case
        const parts = result.split(new RegExp(`${token}(?!\\.\\d)`));
        if (parts.length !== masked.split(token).length) {
          throw new Error(`The variable ${reference} can't be kept as is at this place of the query.`);
        }
        result = parts.join(reference);
      }
      return result;
    },
  };
}
