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

import type { OptionsEditorProps } from '@perses-dev/plugin-system';
import { produce } from 'immer';
import { useState } from 'react';

type QuerySpec = {
  query?: string;
};

/**
 * useQueryState keeps a local copy of the query so the panel preview is not refreshed on every keystroke. The value
 * is committed to the spec when the editor loses focus.
 */
export function useQueryState<T extends QuerySpec>(
  props: OptionsEditorProps<T>,
): {
  query: string;
  handleQueryChange: (value: string) => void;
  handleQueryBlur: () => void;
} {
  const { onChange, value } = props;
  const [query, setQuery] = useState(value.query ?? '');
  const [lastSyncedQuery, setLastSyncedQuery] = useState(value.query);

  if (value.query !== lastSyncedQuery) {
    setQuery(value.query ?? '');
    setLastSyncedQuery(value.query);
  }

  return {
    query,
    handleQueryChange: (nextQuery: string): void => {
      setQuery(nextQuery);
    },
    handleQueryBlur: (): void => {
      setLastSyncedQuery(query);
      onChange(
        produce(value, (draft) => {
          draft.query = query;
        }),
      );
    },
  };
}
