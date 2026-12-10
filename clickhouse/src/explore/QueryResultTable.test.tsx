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

import type * as PluginSystemModule from '@perses-dev/plugin-system';
import type { QueryDefinition } from '@perses-dev/spec';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';

import type { StubClient } from '../test/stubs';
import { stubClient, stubDatasourceStore, stubResponse } from '../test/stubs';
import { QueryResultTables, toResultTable } from './QueryResultTable';

const START = new Date('2026-01-01T00:00:00Z');
const END = new Date('2026-01-01T01:00:00Z');

const mocks = vi.hoisted(() => ({
  client: undefined as unknown,
  tables: [] as Array<{ headers: string[]; rows: unknown[] }>,
}));

vi.mock('use-resize-observer', () => ({
  useResizeObserver: (): unknown => ({ width: 1000, ref: vi.fn() }),
}));

// The table of the components is virtualized: it renders nothing in jsdom. What it is given is what matters.
vi.mock('@perses-dev/components', async (importOriginal) => {
  const actual = await importOriginal<object>();
  return {
    ...actual,
    Table: ({ columns, data }: { columns: Array<{ header: string }>; data: unknown[] }): null => {
      mocks.tables.push({ headers: columns.map((column) => column.header), rows: data });
      return null;
    },
  };
});

vi.mock('@perses-dev/plugin-system', async (importOriginal) => {
  const actual = await importOriginal<typeof PluginSystemModule>();
  return {
    ...actual,
    useDatasourceStore: (): unknown => stubDatasourceStore(mocks.client),
    useAllVariableValues: (): unknown => ({}),
    useTimeRange: (): unknown => ({ absoluteTimeRange: { start: START, end: END } }),
  };
});

function timeSeriesQuery(query: string, spec: Record<string, unknown> = {}): QueryDefinition {
  return {
    kind: 'TimeSeriesQuery',
    spec: { plugin: { kind: 'ClickHouseTimeSeriesQuery', spec: { ...spec, query } } },
  };
}

function renderTables(queries: QueryDefinition[]): StubClient {
  const client = stubClient(() =>
    stubResponse(
      [
        ['ServiceName', 'LowCardinality(String)'],
        ['spans', 'UInt64'],
        ['p95_ms', 'Float64'],
      ],
      [
        ['cart', '120', 30.5],
        ['ad', '80', 12],
        ['checkout', '200', null],
      ],
    ),
  );
  mocks.client = client;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree: ReactElement = (
    <QueryClientProvider client={queryClient}>
      <QueryResultTables queries={queries} height={500} runs={0} />
    </QueryClientProvider>
  );
  render(tree);
  return client;
}

describe('toResultTable', () => {
  it('keeps the columns and the rows of the result in their order, named like in the result', () => {
    const table = toResultTable(
      stubResponse(
        [
          ['spans', 'UInt64'],
          ['ServiceName', 'String'],
          ['spans', 'Nullable(Float64)'],
          ['attributes', 'Map(String, String)'],
        ],
        [
          ['3', 'web', 1.5, { a: '1' }],
          ['10', 'api', null, {}],
        ],
      ),
    );
    expect(table.columns.map((column) => column.header)).toEqual(['spans', 'ServiceName', 'spans', 'attributes']);
    // Columns of the same name stay apart.
    expect(new Set(table.columns.map((column) => column.accessorKey)).size).toBe(4);
    // Every column is aligned to the start, numbers included.
    expect(table.columns.map((column) => column.align)).toEqual(['left', 'left', 'left', 'left']);
    expect(table.rows).toEqual([
      { c0: 3, c1: 'web', c2: 1.5, c3: '{"a":"1"}' },
      { c0: 10, c1: 'api', c2: null, c3: '{}' },
    ]);
  });
});

describe('QueryResultTables', () => {
  beforeEach(() => {
    mocks.tables = [];
  });

  it('shows the result of a query as ClickHouse returns it', async () => {
    const client = renderTables([timeSeriesQuery('SELECT * FROM t WHERE $__timeFilter(Timestamp)')]);
    await vi.waitFor(() => expect(mocks.tables.length).toBeGreaterThan(0));
    expect(mocks.tables.at(-1)).toEqual({
      headers: ['ServiceName', 'spans', 'p95_ms'],
      rows: [
        { c0: 'cart', c1: 120, c2: 30.5 },
        { c0: 'ad', c1: 80, c2: 12 },
        { c0: 'checkout', c1: 200, c2: null },
      ],
    });
    // The macros are replaced, like for the other views.
    expect(client.statements()[0]).toContain('toDateTime(');
    expect(screen.queryByText('Query #1')).toBeNull();
  });

  it('leaves the settings of the graphs out', async () => {
    const client = renderTables([
      timeSeriesQuery('SELECT $__interval_s AS step', { minStep: '1h', exemplarQuery: 'SELECT 1 AS exemplar' }),
    ]);
    await vi.waitFor(() => expect(client.statements()).toHaveLength(1));
    // The interval of the macros follows the time range of an hour, not the min step of the graph.
    expect(client.statements()[0]).toBe('SELECT 15 AS step');
  });

  it('shows one table per query that is written', async () => {
    const client = renderTables([timeSeriesQuery('SELECT 1'), timeSeriesQuery(''), timeSeriesQuery('SELECT 2')]);
    await vi.waitFor(() => expect(client.statements()).toHaveLength(2));
    expect(await screen.findByText('Query #1')).toBeInTheDocument();
    expect(screen.getByText('Query #3')).toBeInTheDocument();
    expect(screen.queryByText('Query #2')).toBeNull();
  });

  it('reports a failed query', async () => {
    mocks.client = stubClient(() => {
      throw new Error('Unknown table');
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <QueryResultTables queries={[timeSeriesQuery('SELECT 1 FROM nowhere')]} height={500} runs={0} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Unknown table/)).toBeInTheDocument();
  });
});
