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
import type { LogEntry, QueryDefinition } from '@perses-dev/spec';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import type * as UseSchemaModule from '../../model/use-schema';
import { OTEL_TABLES, stubSchemaClient, stubSchemaSource } from '../../test/stubs';
import { SHOW_CONTEXT_EVENT, VIEW_TRACE_EVENT } from './log-actions';
import { LogsResults } from './LogsResults';

const ENTRIES: LogEntry[] = [
  {
    timestamp: 1_800_000_000,
    line: 'GET /api/cart 200',
    labels: { ServiceName: 'cart', TraceId: 'abc', SpanId: 'def' },
  },
  { timestamp: 1_800_000_001, line: 'GET /api/cart 500', labels: { ServiceName: 'cart' } },
  { timestamp: 1_800_000_002, line: 'payment failed', labels: { ServiceName: 'checkout' } },
];

const mocks = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  setData: vi.fn(),
  warningSnackbar: vi.fn(),
  infoSnackbar: vi.fn(),
  panels: [] as Array<{ kind: string; spec: unknown; queries: QueryDefinition[] }>,
}));

vi.mock('@perses-dev/explore', () => ({
  useExplorerManagerContext: (): unknown => ({ data: mocks.data, setData: mocks.setData }),
}));

vi.mock('@perses-dev/dashboards', () => ({
  Panel: ({
    definition,
  }: {
    definition: { spec: { plugin: { kind: string; spec: unknown }; queries: QueryDefinition[] } };
  }): null => {
    mocks.panels.push({ ...definition.spec.plugin, queries: definition.spec.queries });
    return null;
  },
}));

vi.mock('@perses-dev/components', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSnackbar: (): unknown => ({ warningSnackbar: mocks.warningSnackbar, infoSnackbar: mocks.infoSnackbar }),
  useTimeZone: (): unknown => ({ timeZone: 'UTC' }),
}));

vi.mock('@perses-dev/plugin-system', async (importOriginal) => ({
  ...(await importOriginal<typeof PluginSystemModule>()),
  DataQueriesProvider: ({ children }: { children: ReactNode }): ReactNode => children,
  useDataQueries: (): unknown => ({ queryResults: [{ data: { logs: { entries: ENTRIES } } }] }),
}));

const client = stubSchemaClient(OTEL_TABLES, 'otel');
vi.mock('../../model/use-schema', async (importOriginal) => ({
  ...(await importOriginal<typeof UseSchemaModule>()),
  useSchemaSource: (): unknown => stubSchemaSource(client),
}));

function logQuery(spec: Record<string, unknown>): QueryDefinition {
  return { kind: 'LogQuery', spec: { plugin: { kind: 'ClickHouseLogQuery', spec } } };
}

const BUILDER_QUERY = logQuery({
  query: 'SELECT * FROM otel_logs WHERE $__timeFilter(Timestamp) ORDER BY Timestamp DESC LIMIT 1000',
  builder: { table: 'otel_logs', timeColumn: 'Timestamp' },
});

// The log queries the explorer saved last.
function savedLogQueries(): QueryDefinition[] {
  const saved = mocks.setData.mock.lastCall?.[0] as { logQueries?: QueryDefinition[] } | undefined;
  return saved?.logQueries ?? [];
}

function statementOf(query: QueryDefinition | undefined): string {
  return String((query?.spec.plugin.spec as { query?: string } | undefined)?.query);
}

function renderResults(queries: QueryDefinition[]): void {
  mocks.data = { tab: 'logs', logQueries: queries };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LogsResults queries={queries} height={500} />
    </QueryClientProvider>,
  );
}

function sendEvent(name: string, entry: LogEntry): void {
  act(() => {
    window.dispatchEvent(new CustomEvent(name, { detail: JSON.stringify({ id: 0, data: entry }) }));
  });
}

describe('LogsResults', () => {
  beforeEach(() => {
    // The browser storage, which the test environment does not have.
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    mocks.setData.mockClear();
    mocks.warningSnackbar.mockClear();
    mocks.infoSnackbar.mockClear();
    mocks.panels = [];
  });

  it('lists the logs with actions on each of them, beside their fields', () => {
    renderResults([BUILDER_QUERY]);
    const [table] = mocks.panels;
    expect(table?.kind).toBe('LogsTable');
    expect(table?.spec).toMatchObject({
      actions: {
        enabled: true,
        displayWithItem: true,
        actionsList: [{ eventName: SHOW_CONTEXT_EVENT }, { eventName: VIEW_TRACE_EVENT }],
      },
    });
    expect(screen.getByText('Among the 3 logs of the query.')).toBeInTheDocument();
  });

  it('hides the fields and the patterns, and remembers it', () => {
    renderResults([BUILDER_QUERY]);
    fireEvent.click(screen.getByRole('button', { name: 'Hide fields and patterns' }));
    expect(screen.queryByText('Among the 3 logs of the query.')).toBeNull();
    expect(localStorage.getItem('perses-clickhouse-explorer-log-insights')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Show fields and patterns' }));
    expect(screen.getByText('Among the 3 logs of the query.')).toBeInTheDocument();
  });

  it('keeps the logs of a value, writing the filter with the builder', async () => {
    renderResults([BUILDER_QUERY]);
    fireEvent.click(screen.getByRole('button', { name: 'Filter for ServiceName = cart' }));
    await waitFor(() => expect(mocks.setData).toHaveBeenCalled());
    const [query] = savedLogQueries();
    expect(query?.spec.plugin.spec).toMatchObject({
      query: expect.stringContaining("AND ServiceName = 'cart'"),
      builder: { filters: [{ column: 'ServiceName', operator: '=', value: 'cart' }] },
    });
  });

  it('leaves out the logs of a pattern', async () => {
    renderResults([BUILDER_QUERY]);
    fireEvent.click(screen.getByRole('tab', { name: 'Patterns' }));
    fireEvent.click(screen.getByRole('button', { name: 'Filter out the pattern GET /api/cart <*>' }));
    await waitFor(() => expect(mocks.setData).toHaveBeenCalled());
    const [query] = savedLogQueries();
    expect(statementOf(query)).toContain('AND NOT match(Body,');
  });

  it('tells when the builder can not add a filter to the queries', async () => {
    renderResults([logQuery({ query: 'SELECT * FROM a JOIN b ON a.x = b.x' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Filter for ServiceName = cart' }));
    await waitFor(() => expect(mocks.warningSnackbar).toHaveBeenCalled());
    expect(mocks.setData).not.toHaveBeenCalled();
  });

  it('splits the volume by a field', async () => {
    renderResults([BUILDER_QUERY]);
    fireEvent.click(screen.getByRole('button', { name: 'Split the volume by ServiceName' }));
    await waitFor(() =>
      expect(mocks.setData).toHaveBeenCalledWith(expect.objectContaining({ logVolumeBy: 'ServiceName' })),
    );
  });

  it('shows the logs around a log, and the trace of a log', () => {
    renderResults([BUILDER_QUERY]);

    sendEvent(SHOW_CONTEXT_EVENT, ENTRIES[0] as LogEntry);
    expect(screen.getByText(/Logs 30 s around 2027-01-15 08:00:00.000 written by cart/)).toBeInTheDocument();
    const context = mocks.panels.at(-1);
    expect(statementOf(context?.queries[0])).toContain("AND ServiceName = 'cart'");

    sendEvent(VIEW_TRACE_EVENT, ENTRIES[0] as LogEntry);
    expect(mocks.setData).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tab: 'traces',
        spanId: 'def',
        traceQueries: [
          expect.objectContaining({
            spec: { plugin: expect.objectContaining({ spec: { table: 'otel_traces', query: 'abc' } }) },
          }),
        ],
      }),
    );

    // A log without a trace has none to show.
    sendEvent(VIEW_TRACE_EVENT, ENTRIES[1] as LogEntry);
    expect(mocks.infoSnackbar).toHaveBeenCalledWith('This log was not written in a trace.');
  });
});
