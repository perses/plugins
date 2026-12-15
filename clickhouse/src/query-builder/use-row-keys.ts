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

import { useState } from 'react';

interface RowKeysState {
  keys: number[];
  /** Key of the next row. */
  next: number;
}

export interface RowKeys {
  /** One key per row, in the order of the rows. */
  keys: number[];
  /** Forgets the key of a row that is being removed, so that the next rows keep theirs. */
  removeKey: (index: number) => void;
  /** Moves the key of a row that is being moved, so that it keeps its key, and so its inputs. */
  moveKey: (from: number, to: number) => void;
}

/**
 * useRowKeys gives a stable key to each row of a list whose items have no identity, such as the filters of a query:
 * a row keeps its key, and so its input being typed in, when another row is removed.
 */
export function useRowKeys(count: number): RowKeys {
  const [state, setState] = useState<RowKeysState>(() => ({
    keys: Array.from({ length: count }, (_item, index) => index),
    next: count,
  }));

  let { keys } = state;
  if (keys.length !== count) {
    // Rows were added, or the list was replaced: the new rows are the last ones.
    let { next } = state;
    keys = keys.slice(0, count);
    while (keys.length < count) keys.push(next++);
    setState({ keys, next });
  }

  const removeKey = (index: number): void => {
    setState((current) => ({ ...current, keys: current.keys.filter((_key, position) => position !== index) }));
  };

  const moveKey = (from: number, to: number): void => {
    setState((current) => {
      const moved = [...current.keys];
      const [key] = moved.splice(from, 1);
      if (key !== undefined) moved.splice(to, 0, key);
      return { ...current, keys: moved };
    });
  };

  return { keys, removeKey, moveKey };
}
