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

import type { Panel } from '@perses-dev/dashboards';
import { render } from '@testing-library/react';
import type { ComponentProps, ReactElement, ReactNode } from 'react';

import { SQLExplorer } from './SQLExplorer';

const panel = vi.hoisted(() => vi.fn((): null => null));

vi.mock('@perses-dev/dashboards', () => ({ Panel: panel }));
vi.mock('@perses-dev/explore', () => ({
  useExplorerManagerContext: (): object => ({ data: { tab: 'graph', queries: [] }, setData: vi.fn() }),
}));
vi.mock('@perses-dev/plugin-system', () => ({
  DataQueriesProvider: ({ children }: { children: ReactNode }): ReactNode => children,
  MultiQueryEditor: (): ReactElement | null => null,
  useSuggestedStepMs: (): number => 1000,
  useTimeRange: (): object => ({ refresh: vi.fn() }),
}));
vi.mock('use-resize-observer', () => ({ useResizeObserver: (): object => ({ width: 800, ref: vi.fn() }) }));

describe('SQLExplorer', () => {
  // The chart draws all queries on one grid, on which the rows of the sparser query are not next to each other.
  it('connects the points of the graph across gaps', () => {
    render(<SQLExplorer />);

    const [props] = panel.mock.lastCall as unknown as [ComponentProps<typeof Panel>];
    expect(props.definition.spec.plugin).toEqual({ kind: 'TimeSeriesChart', spec: { visual: { connectNulls: true } } });
  });
});
