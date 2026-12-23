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

import type { Table } from '@perses-dev/components';
import type { Panel } from '@perses-dev/dashboards';
import type { MultiQueryEditor } from '@perses-dev/plugin-system';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps, ReactNode } from 'react';

import { SQLExplorer } from './SQLExplorer';

const panel = vi.hoisted(() => vi.fn((): null => null));
const editor = vi.hoisted(() => vi.fn((): null => null));
const refresh = vi.hoisted(() => vi.fn());
const table = vi.hoisted(() => vi.fn((): null => null));
const datasourceStore = vi.hoisted(() => ({
  getDatasourceClient: vi.fn(async () => ({ options: { datasourceUrl: '/proxy/sql', driver: 'postgres' } })),
  listDatasourceSelectItems: vi.fn(async () => []),
}));
const timeRange = vi.hoisted(() => ({
  start: new Date('2026-01-01T00:00:00Z'),
  end: new Date('2026-01-01T01:00:00Z'),
}));
const explorer = vi.hoisted(() => ({ data: {} as object, setData: vi.fn() }));

vi.mock('@perses-dev/components', () => ({ Table: table }));
vi.mock('@perses-dev/dashboards', () => ({ Panel: panel }));
vi.mock('@perses-dev/explore', () => ({
  useExplorerManagerContext: (): object => explorer,
}));
vi.mock('@perses-dev/plugin-system', () => ({
  DataQueriesProvider: ({ children }: { children: ReactNode }): ReactNode => children,
  MultiQueryEditor: editor,
  useSuggestedStepMs: (): number => 1000,
  useTimeRange: (): object => ({ refresh, absoluteTimeRange: timeRange }),
  useDatasourceStore: (): object => datasourceStore,
  useAllVariableValues: (): object => ({}),
  datasourceSelectValueToSelector: vi.fn(),
  isVariableDatasource: (): boolean => false,
}));
vi.mock('use-resize-observer', () => ({ useResizeObserver: (): object => ({ width: 800, ref: vi.fn() }) }));

const QUERY = {
  kind: 'TimeSeriesQuery',
  spec: { plugin: { kind: 'SQLTimeSeriesQuery', spec: { query: 'SELECT 1' } } },
};

// The query as the editor holds it while the default datasource is used
const EDITED_QUERY = {
  ...QUERY,
  spec: { plugin: { kind: 'SQLTimeSeriesQuery', spec: { query: 'SELECT 1', datasource: undefined } } },
};

function editorProps(): ComponentProps<typeof MultiQueryEditor> {
  const [props] = editor.mock.lastCall as unknown as [ComponentProps<typeof MultiQueryEditor>];
  return props;
}

function renderExplorer(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SQLExplorer />
    </QueryClientProvider>,
  );
}

function respond(body: object, status = 200): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

describe('SQLExplorer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    explorer.data = { tab: 'graph', queries: [] };
  });

  it('lists the columns of the result in the table, which needs no time column', async () => {
    explorer.data = { tab: 'table', queries: [QUERY] };
    respond({
      columns: [
        { name: 'host', type: 'TEXT' },
        { name: 'cpu.load', type: 'NUMERIC' },
        { name: 'note', type: 'TEXT' },
      ],
      rows: [{ host: 'web-1', 'cpu.load': 11, note: null }],
    });
    renderExplorer();

    await waitFor(() => expect(table).toHaveBeenCalled());
    const [props] = table.mock.lastCall as unknown as [ComponentProps<typeof Table>];
    expect(props.columns.map((column) => column.header)).toEqual(['host', 'cpu.load', 'note']);
    expect(props.data).toEqual([{ '0': 'web-1', '1': 11, '2': null }]);
  });

  it('shows the error of a query in place of the table', async () => {
    explorer.data = { tab: 'table', queries: [QUERY] };
    respond({ message: 'only read-only queries are allowed' }, 400);
    renderExplorer();

    expect(await screen.findByRole('alert')).toHaveTextContent('only read-only queries are allowed');
    expect(table).not.toHaveBeenCalled();
  });

  // The queries read back from the URL lack the keys holding undefined.
  it('runs an unchanged query again when the default datasource is used', () => {
    explorer.data = { tab: 'table', queries: [QUERY] };
    renderExplorer();

    act(() => editorProps().onChange([EDITED_QUERY]));
    act(() => editorProps().onQueryRun(0, QUERY));

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('leaves a changed query to the new query key', () => {
    explorer.data = { tab: 'table', queries: [QUERY] };
    renderExplorer();

    act(() => editorProps().onChange([]));
    act(() => editorProps().onQueryRun(0, QUERY));

    expect(refresh).not.toHaveBeenCalled();
  });

  // The chart draws all queries on one grid, on which the rows of the sparser query are not next to each other.
  it('connects the points of the graph across gaps', () => {
    renderExplorer();

    const [props] = panel.mock.lastCall as unknown as [ComponentProps<typeof Panel>];
    expect(props.definition.spec.plugin).toEqual({ kind: 'TimeSeriesChart', spec: { visual: { connectNulls: true } } });
  });
});
