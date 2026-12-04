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

import { createContext, useContext } from 'react';

/**
 * How the result of the time series queries being edited is displayed: as a graph, or as a table. A query editor
 * does not know the panel it is edited for. The explorer tells it, so that the editor explains and writes queries for
 * the right display.
 */
export type QueryView = 'graph' | 'table';

export const QueryViewContext = createContext<QueryView | undefined>(undefined);

/** useQueryView returns how the result of the edited queries is displayed, when it is known. */
export function useQueryView(): QueryView | undefined {
  return useContext(QueryViewContext);
}
