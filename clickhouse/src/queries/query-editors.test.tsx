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
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';

import type { QueryView } from '../components/query-view';
import { QueryViewContext } from '../components/query-view';
import type * as UseSchemaModule from '../model/use-schema';
import { OTEL_TABLES, stubSchemaClient, stubSchemaSource } from '../test/stubs';
import { ClickHouseLogQueryEditor } from './click-house-log-query/ClickHouseLogQueryEditor';
import { ClickHouseProfileQueryEditor } from './click-house-profile-query/ClickHouseProfileQueryEditor';
import {
  ClickHouseTimeSeriesQueryEditor,
  seriesNameOptions,
} from './click-house-time-series-query/ClickHouseQueryEditor';
import { ClickHouseTraceQueryEditor } from './click-house-trace-query/ClickHouseTraceQueryEditor';

vi.mock('../model/use-schema', async (importOriginal) => {
  const actual = await importOriginal<typeof UseSchemaModule>();
  // The traces table also exists in another database.
  const traces = OTEL_TABLES.find((table) => table.name === 'otel_traces');
  const tables = traces ? [...OTEL_TABLES, { ...traces, database: 'archive' }] : OTEL_TABLES;
  const source = stubSchemaSource(stubSchemaClient(tables, 'otel'));
  return { ...actual, useSchemaSource: (): unknown => source, useTimeScope: (): undefined => undefined };
});

vi.mock('../components/ClickHouseDatasourceSelect', () => ({
  ClickHouseDatasourceSelect: (): null => null,
}));

// The SQL editor is a code editor: a plain field is enough to edit a statement.
vi.mock('../components/SQLField', () => ({
  SQLField: (props: { label: string; value?: string; onChange: (next: string) => void }): ReactElement => (
    <textarea
      aria-label={props.label}
      value={props.value ?? ''}
      onChange={(event) => props.onChange(event.target.value)}
    />
  ),
}));

const onChange = vi.fn();

function renderEditor(editor: ReactElement, view?: QueryView): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <QueryViewContext.Provider value={view}>{editor}</QueryViewContext.Provider>
    </QueryClientProvider>,
  );
}

describe('query editors', () => {
  beforeEach(() => {
    onChange.mockClear();
  });

  it('explains time series queries, or tables when the result is displayed as a table', () => {
    renderEditor(<ClickHouseTimeSeriesQueryEditor value={{ query: '' }} onChange={onChange} />);
    expect(screen.getByText(/A time series query returns a "time" column/)).toBeInTheDocument();
    // The exemplar query has a help of its own.
    expect(screen.getByText(/An exemplar query returns a time column/)).toBeInTheDocument();
    expect(screen.getByLabelText('Series Name Format')).toBeInTheDocument();
  });

  it('explains tables in the table view of the explorer, and starts the builder on a table', () => {
    renderEditor(<ClickHouseTimeSeriesQueryEditor value={{ query: '' }} onChange={onChange} />, 'table');
    expect(screen.getByText(/A query without a time column is a table/)).toBeInTheDocument();
    expect(screen.queryByText(/A time series query returns a "time" column/)).not.toBeInTheDocument();
    // The table shows the result as it is: the names of the series, the step and the exemplars are for graphs.
    expect(screen.queryByLabelText('Series Name Format')).not.toBeInTheDocument();
    expect(screen.queryByText('Exemplar Query (optional)')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Min Step')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Builder' }));
    expect(onChange).toHaveBeenCalledWith({ query: '', builder: { table: '', format: 'table' } });
  });

  it('follows the format of the builder, whatever the view', () => {
    renderEditor(
      <ClickHouseTimeSeriesQueryEditor
        value={{ query: 'SELECT 1', builder: { table: 'otel_traces', timeColumn: 'Timestamp' } }}
        onChange={onChange}
      />,
      'table',
    );
    expect(screen.getByText(/The builder computes the values over each interval/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({
      query: 'SELECT\n  count() AS count\nFROM otel_traces\nWHERE $__timeFilter(Timestamp)\nORDER BY count DESC',
      builder: { table: 'otel_traces', timeColumn: 'Timestamp', format: 'table' },
    });
  });

  it('does not offer a table in a graph', () => {
    renderEditor(
      <ClickHouseTimeSeriesQueryEditor
        value={{ query: 'SELECT 1', builder: { table: 'otel_traces', timeColumn: 'Timestamp' } }}
        onChange={onChange}
      />,
      'graph',
    );
    expect(screen.queryByRole('group', { name: 'Format of the result' })).not.toBeInTheDocument();
  });

  it('brings a table back to time series in a graph', () => {
    renderEditor(
      <ClickHouseTimeSeriesQueryEditor
        value={{ query: 'SELECT 1', builder: { table: 'otel_traces', timeColumn: 'Timestamp', format: 'table' } }}
        onChange={onChange}
      />,
      'graph',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Time series' }));
    expect(onChange.mock.lastCall?.[0].builder).toEqual({
      table: 'otel_traces',
      timeColumn: 'Timestamp',
      format: 'time_series',
    });
  });

  it('keeps the other settings of a time series query when its statement changes', () => {
    renderEditor(
      <ClickHouseTimeSeriesQueryEditor
        value={{ query: 'SELECT 1', seriesNameFormat: '{{ServiceName}}', minStep: '1m' }}
        onChange={onChange}
      />,
    );

    fireEvent.change(screen.getByLabelText('ClickHouse Query'), { target: { value: 'SELECT 2' } });
    expect(onChange).toHaveBeenLastCalledWith({
      query: 'SELECT 2',
      seriesNameFormat: '{{ServiceName}}',
      minStep: '1m',
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'Use this query' }).at(-1) as HTMLElement);
    expect(onChange.mock.lastCall?.[0].query).toBe('SELECT 1');
    expect(onChange.mock.lastCall?.[0].exemplarQuery).toContain('TraceId AS trace_id');
  });

  it('explains a trace ID, or a trace search', () => {
    renderEditor(
      <ClickHouseTraceQueryEditor value={{ query: ' 5b8efff798038103d269b633813fc60c ' }} onChange={onChange} />,
    );
    expect(screen.getByText(/A trace ID, or a variable holding one, displays the trace/)).toBeInTheDocument();
    // The limit is the one of the searches: a trace ID displays a single trace.
    expect(screen.queryByLabelText('Max Traces')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Trace Table')).toBeInTheDocument();
  });

  it('explains a trace search for a statement', () => {
    renderEditor(
      <ClickHouseTraceQueryEditor
        value={{ query: 'SELECT TraceId, Timestamp FROM otel_traces' }}
        onChange={onChange}
      />,
    );
    expect(screen.getByText(/A trace search returns the "TraceId" and the "Timestamp"/)).toBeInTheDocument();
    expect(screen.getByLabelText('Trace Table')).toBeInTheDocument();
    expect(screen.getByLabelText('Max Traces')).toBeInTheDocument();
  });

  it('reads the traces from the table the builder searches', async () => {
    renderEditor(
      <ClickHouseTraceQueryEditor
        value={{
          query: 'SELECT TraceId, Timestamp\nFROM otel_traces\nWHERE $__timeFilter(Timestamp)',
          limit: 50,
          builder: { table: 'otel_traces', timeColumn: 'Timestamp' },
        }}
        onChange={onChange}
      />,
    );
    // The builder names the table itself.
    expect(screen.queryByLabelText('Trace Table')).not.toBeInTheDocument();

    const table = screen.getByLabelText('Table');
    fireEvent.change(table, { target: { value: 'archive.otel_traces' } });
    fireEvent.blur(table);

    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.lastCall?.[0]).toMatchObject({
      query: 'SELECT TraceId, Timestamp\nFROM archive.otel_traces\nWHERE $__timeFilter(Timestamp)',
      table: 'archive.otel_traces',
      limit: 50,
      builder: { table: 'archive.otel_traces', timeColumn: 'Timestamp' },
    });
  });

  it('explains log and profile queries', () => {
    renderEditor(
      <>
        <ClickHouseLogQueryEditor value={{ query: '' }} onChange={onChange} />
        <ClickHouseProfileQueryEditor value={{ query: '' }} onChange={onChange} />
      </>,
    );
    expect(screen.getByText(/A log query returns a time column/)).toBeInTheDocument();
    expect(screen.getByText(/A profile query returns one row per sample/)).toBeInTheDocument();
  });
});

describe('seriesNameOptions', () => {
  it('suggests each label of the query, then all of them', () => {
    expect(
      seriesNameOptions(
        'SELECT $__timeInterval(Timestamp) AS time, ServiceName, SpanName, count() AS spans FROM t GROUP BY time, ServiceName, SpanName',
      ).map((option) => option.value),
    ).toEqual(['{{ServiceName}}', '{{SpanName}}', '{{ServiceName}} - {{SpanName}}']);
    expect(seriesNameOptions('SELECT count() FROM t')).toEqual([]);
  });
});

describe('suggestions of the trace editor', () => {
  it('suggests the tables of spans as the trace table', async () => {
    renderEditor(
      <ClickHouseTraceQueryEditor value={{ query: 'SELECT TraceId, Timestamp FROM x' }} onChange={onChange} />,
    );
    fireEvent.mouseDown(screen.getByLabelText('Trace Table'));
    expect(await screen.findByRole('option', { name: /^otel_traces/ })).toBeInTheDocument();
  });
});
