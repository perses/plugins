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
import { replaceVariables } from '@perses-dev/plugin-system';

export function parseNumber(value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmedValue: string = value.trim();
  const parsedValue: number = trimmedValue ? Number(trimmedValue) : NaN;
  return isNaN(parsedValue) ? undefined : parsedValue;
}

export function parseInteger(value: string | undefined, throws: boolean = false): number | undefined {
  const parsedValue = parseNumber(value);
  if (parsedValue === undefined) {
    return undefined;
  }
  if (Number.isInteger(parsedValue)) {
    return parsedValue;
  }
  if (throws) {
    throw new Error(`Value is not an integer: ${value}`);
  }
  return Math.trunc(parsedValue);
}

export function replaceOptionalMultilineVariable(
  value: string | undefined,
  variableState: VariableStateMap,
): string | undefined {
  if (value) {
    // Also squish multilines into a single line
    const replaced = replaceVariables(value, variableState).replaceAll('\n', ' ');
    if (replaced !== '') {
      return replaced;
    }
  }
  return undefined;
}

// Splits on ',' and '\n'
export function replaceVariablesAndSplit(value: string, variableState: VariableStateMap): string[] {
  return replaceVariables(value, variableState)
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

export function replaceArrayVariablesAndSplit(value: string[], variableState: VariableStateMap): string[] {
  return value.flatMap((v) => replaceVariablesAndSplit(v, variableState));
}
