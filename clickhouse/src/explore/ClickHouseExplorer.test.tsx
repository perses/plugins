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
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { useContext } from 'react';

import type { QueryView } from '../components/query-view';
import { QueryViewContext } from '../components/query-view';
import { ClickHouseExplorer, getVolumeQueries } from './ClickHouseExplorer';
import type { ClickHouseExplorerQueryParams } from './links';
import { linkToSpan, linkToTrace } from './links';

const mocks = vi.hoisted(() => ({
  data: {} as ClickHouseExplorerQueryParams,
  setData: vi.fn(),
  refresh: vi.fn(),
  panels: [] as string[],
  editors: [] as Array<{ queryTypes: string[]; queries: QueryDefinition[] }>,
  views: [] as Array<QueryView | undefined>,
  tables: [] as Array<{ queries: QueryDefinition[]; runs: number }>,
  // The statements of the queries of the panels.
  volumeQueries: [] as string[],
  warningSnackbar: vi.fn(),
}));

// The datasource has the OpenTelemetry tables.
vi.mock('../model/use-schema', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSchemaSource: (): unknown => ({ selector: { kind: 'ClickHouseDatasource' }, client: undefined }),
}));

vi.mock('@perses-dev/components', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSnackbar: (): unknown => ({ warningSnackbar: mocks.warningSnackbar }),
}));

vi.mock('./traces/TraceComparison', () => ({
  TraceComparison: ({ onFilter }: { onFilter: (attribute: string, value: string) => void }): ReactElement => (
    <button onClick={() => onFilter('SpanAttributes.http.route', '/api/cart')}>Compared value</button>
  ),
}));

// The logs and their insights are tested on their own.
vi.mock('./logs/LogsResults', () => ({
  LogsResults: (): null => {
    mocks.panels.push('LogsResults');
    return null;
  },
}));

vi.mock('./QueryResultTable', () => ({
  QueryResultTables: ({ queries, runs }: { queries: QueryDefinition[]; runs: number }): null => {
    mocks.tables.push({ queries, runs });
    return null;
  },
}));

vi.mock('./schema/SchemaExplorer', () => ({
  SchemaExplorer: (): ReactElement => <div>Schema of the datasource</div>,
}));

vi.mock('@perses-dev/explore', () => ({
  useExplorerManagerContext: (): unknown => ({ data: mocks.data, setData: mocks.setData }),
}));

vi.mock('@perses-dev/dashboards', () => ({
  Panel: ({ definition }: { definition: { spec: { plugin: { kind: string }; queries: QueryDefinition[] } } }): null => {
    mocks.panels.push(definition.spec.plugin.kind);
    for (const query of definition.spec.queries) {
      mocks.volumeQueries.push(String((query.spec.plugin.spec as { query?: string }).query));
    }
    return null;
  },
}));

vi.mock('use-resize-observer', () => ({
  useResizeObserver: (): unknown => ({ width: 1000, ref: vi.fn() }),
}));

vi.mock('@perses-dev/plugin-system', async (importOriginal) => {
  const actual = await importOriginal<typeof PluginSystemModule>();
  return {
    ...actual,
    useTimeRange: (): unknown => ({ refresh: mocks.refresh }),
    useSuggestedStepMs: (): number => 15_000,
    useDataQueries: (): unknown => ({ queryResults: [], isFetching: false, isPending: false }),
    DataQueriesProvider: ({ children }: { children: ReactNode }): ReactNode => children,
    MultiQueryEditor: ({
      queryTypes,
      queries,
      onChange,
      onQueryRun,
    }: {
      queryTypes: string[];
      queries: QueryDefinition[];
      onChange: (queries: QueryDefinition[]) => void;
      onQueryRun: () => void;
    }): ReactElement => {
      mocks.editors.push({ queryTypes, queries });
      // The view the query editors are told about.
      mocks.views.push(useContext(QueryViewContext));
      return (
        <>
          <button onClick={() => onChange([traceQuery('SELECT TraceId, Timestamp FROM otel_traces')])}>Edit</button>
          <button onClick={onQueryRun}>Run Query</button>
        </>
      );
    },
  };
});

function traceQuery(query: string, spec: Record<string, unknown> = {}): QueryDefinition {
  return { kind: 'TraceQuery', spec: { plugin: { kind: 'ClickHouseTraceQuery', spec: { ...spec, query } } } };
}

function logQuery(query: string): QueryDefinition {
  return { kind: 'LogQuery', spec: { plugin: { kind: 'ClickHouseLogQuery', spec: { query } } } };
}

function profileQuery(query: string): QueryDefinition {
  return { kind: 'ProfileQuery', spec: { plugin: { kind: 'ClickHouseProfileQuery', spec: { query } } } };
}

const TIME_SERIES_QUERY: QueryDefinition = {
  kind: 'TimeSeriesQuery',
  spec: { plugin: { kind: 'ClickHouseTimeSeriesQuery', spec: { query: 'SELECT 1 AS value' } } },
};

function parseLink(link: string): { explorer: string | null; data: unknown; tz: string | null } {
  const params = new URLSearchParams(link.split('?')[1]);
  return { explorer: params.get('explorer'), data: JSON.parse(params.get('data') ?? 'null'), tz: params.get('tz') };
}

describe('ClickHouseExplorer', () => {
  beforeEach(() => {
    mocks.setData.mockClear();
    mocks.refresh.mockClear();
    mocks.panels = [];
    mocks.editors = [];
    mocks.views = [];
    mocks.tables = [];
  });

  it('graphs the time series queries by default, and lists them in the table tab', () => {
    mocks.data = { queries: [TIME_SERIES_QUERY] };
    const { unmount } = render(<ClickHouseExplorer />);
    expect(mocks.panels).toEqual(['TimeSeriesChart']);
    expect(mocks.editors.at(-1)).toEqual({ queryTypes: ['TimeSeriesQuery'], queries: [TIME_SERIES_QUERY] });
    expect(mocks.views.at(-1)).toBe('graph');
    unmount();

    mocks.panels = [];
    mocks.data = { tab: 'table', queries: [TIME_SERIES_QUERY] };
    render(<ClickHouseExplorer />);
    // The table shows the results as ClickHouse returns them, not their series.
    expect(mocks.panels).toEqual([]);
    expect(mocks.tables.at(-1)).toEqual({ queries: [TIME_SERIES_QUERY], runs: 0 });
    // The editors explain, and write, the queries of a table.
    expect(mocks.views.at(-1)).toBe('table');

    // Running the queries again reads them again, even unchanged.
    fireEvent.click(screen.getByRole('button', { name: 'Run Query' }));
    expect(mocks.tables.at(-1)?.runs).toBe(1);
  });

  it('lists the logs of the log queries under their volume', () => {
    mocks.data = { tab: 'logs', logQueries: [logQuery('')] };
    const { rerender } = render(<ClickHouseExplorer />);
    expect(mocks.panels).toEqual([]);
    expect(mocks.editors.at(-1)).toEqual({ queryTypes: ['LogQuery'], queries: [logQuery('')] });
    // Only the editors of the time series queries are told how their result is displayed.
    expect(mocks.views.at(-1)).toBeUndefined();

    mocks.data = { tab: 'logs', logQueries: [logQuery('SELECT Timestamp, Body FROM otel_logs LIMIT 100')] };
    rerender(<ClickHouseExplorer />);
    expect(mocks.panels).toEqual(['TimeSeriesChart', 'LogsResults']);

    // A query whose logs can not be counted is listed without its volume.
    mocks.panels = [];
    mocks.data = { tab: 'logs', logQueries: [logQuery('SELECT message FROM app_logs')] };
    rerender(<ClickHouseExplorer />);
    expect(mocks.panels).toEqual(['LogsResults']);
  });

  it('splits the volume of the logs by an expression, until the split is removed', () => {
    mocks.data = {
      tab: 'logs',
      logQueries: [logQuery('SELECT Timestamp, Body, ServiceName FROM otel_logs LIMIT 100')],
      logVolumeBy: 'ServiceName',
    };
    render(<ClickHouseExplorer />);
    expect(mocks.volumeQueries.at(-1)).toContain("ifNull(toString(ServiceName), '')");

    fireEvent.click(screen.getByTestId('CancelIcon'));
    expect(mocks.setData).toHaveBeenLastCalledWith(expect.objectContaining({ logVolumeBy: undefined }));
  });

  it('runs the log queries, keeping the ones of the other tabs', () => {
    mocks.data = { tab: 'logs', queries: [TIME_SERIES_QUERY], logQueries: [logQuery('SELECT 1')] };
    render(<ClickHouseExplorer />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run Query' }));

    expect(mocks.setData).toHaveBeenCalledWith({
      tab: 'logs',
      queries: [TIME_SERIES_QUERY],
      logQueries: [traceQuery('SELECT TraceId, Timestamp FROM otel_traces')],
    });
  });

  it('browses the schema of the datasource in its own tab', () => {
    mocks.data = { queries: [TIME_SERIES_QUERY] };
    render(<ClickHouseExplorer />);

    fireEvent.click(screen.getByRole('tab', { name: 'Schema' }));
    expect(mocks.setData).toHaveBeenCalledWith({ queries: [TIME_SERIES_QUERY], tab: 'schema' });

    mocks.data = { tab: 'schema', queries: [TIME_SERIES_QUERY] };
    render(<ClickHouseExplorer />);
    expect(screen.getByText('Schema of the datasource')).toBeInTheDocument();
  });

  it('keeps the queries of the other tabs when it switches tab or runs queries', () => {
    mocks.data = { tab: 'traces', queries: [TIME_SERIES_QUERY], traceQueries: [traceQuery('SELECT 1')], spanId: 'a' };
    render(<ClickHouseExplorer />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run Query' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Profiles' }));

    expect(mocks.setData).toHaveBeenNthCalledWith(1, {
      tab: 'traces',
      queries: [TIME_SERIES_QUERY],
      traceQueries: [traceQuery('SELECT TraceId, Timestamp FROM otel_traces')],
      // The selected span was the one of the previous trace.
      spanId: undefined,
    });
    expect(mocks.setData).toHaveBeenNthCalledWith(2, { ...mocks.data, tab: 'profiles' });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('refreshes the queries when they are run again unchanged', () => {
    // A structurally equal copy, as when the state of the explorer is read back from the URL.
    mocks.data = { tab: 'traces', traceQueries: [traceQuery('SELECT 1')] };
    render(<ClickHouseExplorer />);

    fireEvent.click(screen.getByRole('button', { name: 'Run Query' }));

    expect(mocks.setData).toHaveBeenCalledWith({ tab: 'traces', traceQueries: [traceQuery('SELECT 1')] });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it('displays the trace when the query is a trace ID, and shows the queries of a followed link', () => {
    mocks.data = { tab: 'traces', traceQueries: [traceQuery('SELECT 1')] };
    const { rerender } = render(<ClickHouseExplorer />);
    expect(mocks.panels).toEqual([]);

    // A link to a trace replaces the state of the explorer.
    mocks.data = { tab: 'traces', traceQueries: [traceQuery('5b8efff798038103d269b633813fc60c')], spanId: 'abc' };
    rerender(<ClickHouseExplorer />);

    expect(mocks.panels).toEqual(['TracingGanttChart']);
    expect(mocks.editors.at(-1)?.queries).toEqual([traceQuery('5b8efff798038103d269b633813fc60c')]);
  });

  it('lists the logs of the trace displayed', () => {
    mocks.data = { tab: 'traces', traceQueries: [traceQuery('5B8EFFF798038103D269B633813FC60C')] };
    render(<ClickHouseExplorer />);

    fireEvent.click(screen.getByRole('button', { name: 'Logs of this trace' }));
    const saved = mocks.setData.mock.lastCall?.[0] as ClickHouseExplorerQueryParams;
    expect(saved.tab).toBe('logs');
    expect(saved.logQueries?.[0]?.spec.plugin.spec).toMatchObject({
      query: expect.stringContaining("AND TraceId = '5b8efff798038103d269b633813fc60c'"),
    });
  });

  it('compares the spans of a search, and keeps the spans of a value', () => {
    const search = traceQuery('SELECT TraceId, Timestamp FROM otel_traces WHERE $__timeFilter(Timestamp)');
    mocks.data = { tab: 'traces', traceQueries: [search] };
    render(<ClickHouseExplorer />);

    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    fireEvent.click(screen.getByRole('button', { name: 'Compared value' }));
    const saved = mocks.setData.mock.lastCall?.[0] as ClickHouseExplorerQueryParams;
    expect(saved.traceQueries?.[0]?.spec.plugin.spec).toMatchObject({
      query: expect.stringContaining("AND SpanAttributes['http.route'] = '/api/cart'"),
    });
  });

  it('tells when a search the builder can not write can not be filtered', () => {
    mocks.data = { tab: 'traces', traceQueries: [traceQuery('SELECT TraceId, Timestamp FROM a JOIN b ON a.x = b.x')] };
    render(<ClickHouseExplorer />);

    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    fireEvent.click(screen.getByRole('button', { name: 'Compared value' }));
    expect(mocks.warningSnackbar).toHaveBeenCalled();
  });

  it('draws the profile once a query is written', () => {
    mocks.data = { tab: 'profiles', profileQueries: [profileQuery('')] };
    const { rerender } = render(<ClickHouseExplorer />);
    expect(mocks.panels).toEqual([]);

    mocks.data = { tab: 'profiles', profileQueries: [profileQuery('SELECT FunctionNames AS stack FROM p')] };
    rerender(<ClickHouseExplorer />);
    expect(mocks.panels).toEqual(['FlameChart']);
  });
});

describe('getVolumeQueries', () => {
  it('counts the logs of the queries that can be counted', () => {
    const queries = getVolumeQueries([
      logQuery('SELECT Timestamp, Body, SeverityText FROM otel_logs ORDER BY Timestamp DESC LIMIT 100'),
      logQuery('SELECT message FROM app_logs'),
      logQuery(''),
    ]);

    expect(queries).toHaveLength(1);
    expect(queries[0]?.kind).toBe('TimeSeriesQuery');
    expect(queries[0]?.spec.plugin).toMatchObject({
      kind: 'ClickHouseTimeSeriesQuery',
      spec: { seriesNameFormat: '{{level}}' },
    });
  });
});

describe('trace links', () => {
  const searchQuery = traceQuery('SELECT TraceId, Timestamp FROM otel_traces', {
    datasource: { kind: 'ClickHouseDatasource', name: 'traces' },
    table: 'otel.otel_traces',
    limit: 50,
  });

  it('opens a trace in the explorer, where the search found it', () => {
    const link = linkToTrace(searchQuery, 'America/New_York');

    expect(parseLink(link)).toEqual({
      explorer: 'ClickHouse-ClickHouseExplorer',
      data: {
        tab: 'traces',
        traceQueries: [
          traceQuery('${traceId}', {
            datasource: { kind: 'ClickHouseDatasource', name: 'traces' },
            table: 'otel.otel_traces',
          }),
        ],
      },
      tz: 'America/New_York',
    });
    // The panels replace the variables of the link: they are not encoded.
    expect(link).toContain('${traceId}');
    expect(link).not.toContain('%24%7B');
  });

  it('opens a span of a trace, with the default datasource and table', () => {
    const link = linkToSpan(traceQuery('abcd'), 'local');

    expect(parseLink(link).data).toEqual({
      tab: 'traces',
      traceQueries: [traceQuery('${traceId}')],
      spanId: '${spanId}',
    });
    expect(link).toContain('${spanId}');
  });
});
