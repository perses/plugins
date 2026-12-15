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

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';

import type * as UseSchemaModule from '../../model/use-schema';
import type { SchemaSource } from '../../model/use-schema';
import type { StubClient } from '../../test/stubs';
import { OTEL_TABLES, stubClient, stubSchemaClient, stubSchemaSource } from '../../test/stubs';
import type { ClickHouseExplorerQueryParams } from '../links';
import { SchemaExplorer } from './SchemaExplorer';

const mocks = vi.hoisted(() => ({
  data: {} as ClickHouseExplorerQueryParams,
  setData: vi.fn(),
  source: undefined as SchemaSource | undefined,
  timeColumns: [] as Array<string | undefined>,
}));

vi.mock('@perses-dev/explore', () => ({
  useExplorerManagerContext: (): unknown => ({ data: mocks.data, setData: mocks.setData }),
}));

vi.mock('../../model/use-schema', async (importOriginal) => {
  const actual = await importOriginal<typeof UseSchemaModule>();
  return {
    ...actual,
    useSchemaSource: (): unknown => mocks.source,
    useTimeScope: (column: string | undefined): undefined => {
      mocks.timeColumns.push(column);
      return undefined;
    },
  };
});

vi.mock('../../components/ClickHouseDatasourceSelect', () => ({
  ClickHouseDatasourceSelect: (): null => null,
}));

function renderExplorer(): { rerender: () => void } {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <SchemaExplorer />
    </QueryClientProvider>
  );
  const { rerender } = render(tree());
  return { rerender: () => rerender(tree()) };
}

describe('SchemaExplorer', () => {
  let client: StubClient;

  beforeEach(() => {
    mocks.setData.mockClear();
    mocks.timeColumns = [];
    mocks.data = { tab: 'schema', queries: [] };
    client = stubSchemaClient(OTEL_TABLES, 'otel');
    mocks.source = stubSchemaSource(client);
  });

  it('lists the tables of the database of the datasource, then of the selected one', async () => {
    const { rerender } = renderExplorer();

    const tables = await screen.findByRole('list', { name: 'Tables of otel' });
    expect(within(tables).getByText('otel_logs')).toBeInTheDocument();
    expect(within(tables).getByText('otel_traces')).toBeInTheDocument();
    expect(within(tables).queryByText('cities')).not.toBeInTheDocument();
    expect(within(tables).getAllByText('MergeTree · 1.2K rows')).toHaveLength(2);

    fireEvent.change(screen.getByLabelText('Search tables'), { target: { value: 'TRACE' } });
    expect(within(tables).queryByText('otel_logs')).not.toBeInTheDocument();
    expect(within(tables).getByText('otel_traces')).toBeInTheDocument();

    mocks.data = { ...mocks.data, schema: { database: 'geo' } };
    rerender();
    expect(
      within(screen.getByRole('list', { name: 'Tables of geo' })).getByText('No table matches.'),
    ).toBeInTheDocument();
  });

  it('keeps the selected table in the state of the explorer', async () => {
    renderExplorer();

    fireEvent.click(await screen.findByRole('button', { name: /otel_logs/ }));

    expect(mocks.setData).toHaveBeenCalledWith({
      ...mocks.data,
      schema: { datasource: undefined, database: 'otel', table: 'otel_logs' },
    });
  });

  it('describes a table: its columns, the keys of its maps and their values', async () => {
    mocks.data = { ...mocks.data, schema: { table: 'otel_logs' } };
    renderExplorer();

    expect(await screen.findByText('OpenTelemetry logs')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'otel.otel_logs' })).toBeInTheDocument();
    const columns = screen.getByRole('table', { name: 'Columns of the table' });
    expect(within(columns).getByText('Map(LowCardinality(String), String)')).toBeInTheDocument();
    // The values are read from the time range, with the time column of the table.
    expect(mocks.timeColumns.at(-1)).toBe('Timestamp');

    fireEvent.click(screen.getByRole('button', { name: 'Show the values of ServiceName' }));
    expect(await within(columns).findByText('checkout')).toBeInTheDocument();
    expect(within(columns).getByText('frontend')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show the keys of LogAttributes' }));
    fireEvent.click(await within(columns).findByRole('button', { name: 'order.id' }));
    expect(await within(columns).findByText('42')).toBeInTheDocument();
    expect(client.statements()).toContain(
      [
        'SELECT toString(sampled) AS value, count() AS rows',
        "FROM (SELECT LogAttributes['order.id'] AS sampled FROM `otel`.`otel_logs`  LIMIT 100000)",
        'GROUP BY value',
        'ORDER BY rows DESC, value',
        'LIMIT 100',
      ].join('\n'),
    );
  });

  it('shows the rows of a table', async () => {
    mocks.data = { ...mocks.data, schema: { table: 'otel_logs' } };
    renderExplorer();

    fireEvent.click(await screen.findByRole('tab', { name: 'Rows' }));

    const rows = await screen.findByRole('table', { name: 'Rows of the table' });
    expect(within(rows).getByText('Order placed')).toBeInTheDocument();
    expect(within(rows).getByText('{"order.id":"42"}')).toBeInTheDocument();
    expect(client.statements().at(-1)).toBe('SELECT * FROM `otel`.`otel_logs`\nLIMIT 50');
  });

  it('opens the tabs of the explorer with a query on the table', async () => {
    mocks.data = { ...mocks.data, schema: { table: 'otel_traces' } };
    renderExplorer();

    expect(await screen.findByRole('button', { name: 'Search traces' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Graph over time' }));

    expect(mocks.setData).toHaveBeenCalledWith({
      ...mocks.data,
      tab: 'graph',
      queries: [
        {
          kind: 'TimeSeriesQuery',
          spec: {
            plugin: {
              kind: 'ClickHouseTimeSeriesQuery',
              spec: {
                query: [
                  'SELECT',
                  '  $__timeInterval(Timestamp) AS time,',
                  '  ServiceName,',
                  '  count() AS count',
                  'FROM otel_traces',
                  'WHERE $__timeFilter(Timestamp)',
                  'GROUP BY time, ServiceName',
                  'ORDER BY time',
                ].join('\n'),
                builder: {
                  table: 'otel_traces',
                  timeColumn: 'Timestamp',
                  aggregations: [{ function: 'count' }],
                  groupBy: ['ServiceName'],
                },
              },
            },
          },
        },
      ],
    });
  });

  it('names a table of another database with its database, and only summarizes a table without a time', async () => {
    mocks.data = { ...mocks.data, schema: { database: 'geo', table: 'cities' } };
    renderExplorer();

    fireEvent.click(await screen.findByRole('button', { name: 'Summarize in a table' }));

    expect(screen.queryByRole('button', { name: 'Graph over time' })).not.toBeInTheDocument();
    expect(screen.getByText(/The table has no time column/)).toBeInTheDocument();
    expect(mocks.setData.mock.lastCall?.[0].queries[0].spec.plugin.spec.query).toBe(
      'SELECT\n  count() AS count\nFROM geo.cities\nORDER BY count DESC',
    );
  });

  it('tells when the tables can not be listed', async () => {
    mocks.source = stubSchemaSource(
      stubClient(() => {
        throw new Error('ClickHouse query failed: Code: 497. DB::Exception: Not enough privileges');
      }),
    );
    renderExplorer();

    expect(await screen.findByText(/Not enough privileges/)).toBeInTheDocument();
  });
});
