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
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { useState } from 'react';

import { QUERY_HELP } from '../components/query-help';
import type * as UseSchemaModule from '../model/use-schema';
import type { SchemaSource } from '../model/use-schema';
import type { StubClient } from '../test/stubs';
import { OTEL_TABLES, stubSchemaClient, stubSchemaSource } from '../test/stubs';
import type { ClickHouseQueryBuilderSpec } from './query-builder-types';
import type { QueryFieldProps } from './QueryField';
import { QueryField } from './QueryField';

const mocks = vi.hoisted(() => ({ source: undefined as SchemaSource | undefined }));

vi.mock('../model/use-schema', async (importOriginal) => {
  const actual = await importOriginal<typeof UseSchemaModule>();
  return {
    ...actual,
    useSchemaSource: (): unknown => mocks.source,
    // The values are read whatever the time range.
    useTimeScope: (): undefined => undefined,
  };
});

// The SQL editor is a code editor: a plain field is enough to edit the statement.
vi.mock('../components/SQLField', () => ({
  SQLField: (props: { label: string; value: string; onChange: (next: string) => void }): ReactElement => (
    <textarea aria-label={props.label} value={props.value} onChange={(event) => props.onChange(event.target.value)} />
  ),
}));

type FieldState = { query: string; builder?: ClickHouseQueryBuilderSpec };

const onChange = vi.fn();

// Holds the query as an editor does, so that the field shows what it saved.
function Harness(props: Partial<QueryFieldProps> & { initial: FieldState }): ReactElement {
  const { initial, ...fieldProps } = props;
  const [state, setState] = useState(initial);
  return (
    <QueryField
      kind="logs"
      helpKind="logs"
      label="ClickHouse Query"
      datasource={undefined}
      {...fieldProps}
      query={state.query}
      builder={state.builder}
      onChange={(query, builder) => {
        onChange(query, builder);
        setState({ query, builder });
      }}
    />
  );
}

function renderField(props: Partial<QueryFieldProps> & { initial: FieldState }): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <Harness {...props} />
    </QueryClientProvider>,
  );
}

function type(label: string, text: string): void {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value: text } });
  fireEvent.blur(input);
}

const LOGS_QUERY = [
  'SELECT Timestamp, Body, SeverityText, ServiceName, TraceId, LogAttributes',
  'FROM otel_logs',
  'WHERE $__timeFilter(Timestamp)',
  'ORDER BY Timestamp DESC',
  'LIMIT 1000',
].join('\n');
const LOGS_BUILDER: ClickHouseQueryBuilderSpec = {
  table: 'otel_logs',
  timeColumn: 'Timestamp',
  columns: ['Timestamp', 'Body', 'SeverityText', 'ServiceName', 'TraceId', 'LogAttributes'],
  filters: [{ column: 'ServiceName', operator: '=', value: '' }],
};

describe('QueryField', () => {
  let client: StubClient;

  beforeEach(() => {
    onChange.mockClear();
    client = stubSchemaClient(OTEL_TABLES, 'otel');
    mocks.source = stubSchemaSource(client);
  });

  it('edits the query as SQL by default, with the help of its kind', () => {
    renderField({ initial: { query: 'SELECT 1' } });

    expect(screen.getByRole('button', { name: 'SQL' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/A log query returns a time column/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('ClickHouse Query'), { target: { value: 'SELECT 2' } });
    expect(onChange).toHaveBeenLastCalledWith('SELECT 2', undefined);

    fireEvent.click(screen.getAllByRole('button', { name: 'Use this query' })[0] as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith(QUERY_HELP.logs.examples[0]?.query, undefined);
  });

  it('starts the builder on the OpenTelemetry table of the query', async () => {
    renderField({ initial: { query: '' } });

    fireEvent.click(screen.getByRole('button', { name: 'Builder' }));

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(LOGS_QUERY, LOGS_BUILDER));
    expect(screen.getByLabelText('Table')).toHaveValue('otel_logs');
    expect(screen.getByLabelText('ClickHouse Query written by the builder')).toHaveTextContent('FROM otel_logs');
    // The help is the one of the builder.
    expect(screen.getByText(/The builder reads the rows of the table as logs/)).toBeInTheDocument();
    expect(screen.queryByText('Examples and macros')).not.toBeInTheDocument();
  });

  it('keeps a query written by hand until a table is selected', async () => {
    renderField({ initial: { query: 'SELECT now() AS time, 1 AS line' } });

    // The builder can not read this query: a new one is started.
    fireEvent.click(screen.getByRole('button', { name: 'Builder' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start a new query' }));

    expect(onChange).toHaveBeenLastCalledWith('SELECT now() AS time, 1 AS line', { table: '' });
    expect(screen.getByText(/it is replaced once a table is selected/)).toBeInTheDocument();
    expect(screen.getByLabelText('ClickHouse Query written by the builder')).toHaveTextContent('SELECT now() AS time');

    type('Table', 'otel_logs');

    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(LOGS_QUERY, LOGS_BUILDER));
    expect(screen.queryByText(/was not written by the builder/)).not.toBeInTheDocument();
  });

  it('starts a time series builder from any table, with the settings of the editor', () => {
    renderField({
      kind: 'time-series',
      helpKind: 'table',
      initial: { query: '' },
      initialBuilder: { format: 'table' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Builder' }));

    expect(onChange).toHaveBeenLastCalledWith('', { table: '', format: 'table' });
    expect(screen.getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('ClickHouse Query written by the builder')).toHaveTextContent('Select a table');
  });

  it('writes the query again each time the builder is edited', async () => {
    renderField({ initial: { query: LOGS_QUERY, builder: LOGS_BUILDER } });
    // The columns of the table are read, to suggest them.
    await waitFor(() => expect(client.statements().some((sql) => sql.includes('system.columns'))).toBe(true));

    type('Value', 'checkout');
    expect(onChange).toHaveBeenLastCalledWith(
      LOGS_QUERY.replace(
        'WHERE $__timeFilter(Timestamp)',
        "WHERE $__timeFilter(Timestamp)\n  AND ServiceName = 'checkout'",
      ),
      { ...LOGS_BUILDER, filters: [{ column: 'ServiceName', operator: '=', value: 'checkout' }] },
    );

    type('Limit', '50');
    expect(onChange.mock.lastCall?.[0]).toContain('LIMIT 50');
    expect(onChange.mock.lastCall?.[1]).toMatchObject({ limit: 50 });

    fireEvent.click(screen.getByRole('button', { name: 'Remove filter' }));
    expect(onChange.mock.lastCall?.[0]).not.toContain('checkout');
    expect(onChange.mock.lastCall?.[1]).not.toHaveProperty('filters');
  });

  it('suggests the columns of the table, the keys of its maps and the values of a column', async () => {
    renderField({ initial: { query: LOGS_QUERY, builder: LOGS_BUILDER } });

    const column = screen.getByLabelText('Column');
    fireEvent.mouseDown(column);
    const options = await screen.findByRole('listbox');
    await waitFor(() => expect(within(options).getByText("LogAttributes['order.id']")).toBeInTheDocument());
    expect(within(options).getByText('Body')).toBeInTheDocument();
    fireEvent.blur(column);

    // The values are only read once they are asked for.
    expect(client.statements().some((sql) => sql.includes('AS sampled'))).toBe(false);
    fireEvent.mouseDown(screen.getByLabelText('Value'));
    const values = await screen.findByRole('option', { name: 'checkout' });
    fireEvent.click(values);

    expect(onChange.mock.lastCall?.[0]).toContain("AND ServiceName = 'checkout'");
  });

  it('suggests the keys and the values of the rows meeting the filters above', async () => {
    renderField({
      initial: {
        query: LOGS_QUERY,
        builder: {
          ...LOGS_BUILDER,
          filters: [
            { column: 'ServiceName', operator: '=', value: 'checkout' },
            { column: 'SeverityText', operator: '=', value: '' },
          ],
        },
      },
    });

    const [, secondValue] = screen.getAllByLabelText('Value');
    fireEvent.mouseDown(secondValue as HTMLElement);
    await waitFor(() =>
      expect(
        client
          .statements()
          .some((sql) => sql.includes('SeverityText AS sampled') && sql.includes("(ServiceName = 'checkout')")),
      ).toBe(true),
    );
    // The keys of the maps are the ones of the rows of the first filter.
    await waitFor(() =>
      expect(
        client.statements().some((sql) => sql.includes('AS map_key') && sql.includes("(ServiceName = 'checkout')")),
      ).toBe(true),
    );
  });

  it('keeps the builder as it is while its table is typed again', async () => {
    renderField({ initial: { query: LOGS_QUERY, builder: LOGS_BUILDER } });

    // An emptied input is not a table: nothing is saved before the input loses the focus.
    const table = screen.getByLabelText('Table');
    fireEvent.change(table, { target: { value: '' } });
    fireEvent.change(table, { target: { value: 'otel_tr' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText('ClickHouse Query written by the builder')).toHaveTextContent('FROM otel_logs');

    fireEvent.change(table, { target: { value: 'otel_traces' } });
    fireEvent.blur(table);

    // The other table gets the query that suits its columns.
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        'SELECT *\nFROM otel_traces\nWHERE $__timeFilter(Timestamp)\nORDER BY Timestamp DESC\nLIMIT 1000',
        { table: 'otel_traces', timeColumn: 'Timestamp' },
      ),
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(table).toHaveValue('otel_traces');
  });

  it('only keeps the last table selected while the columns of the tables are read', async () => {
    renderField({ initial: { query: LOGS_QUERY, builder: LOGS_BUILDER } });

    type('Table', 'otel_traces');
    type('Table', 'geo.cities');

    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith('SELECT *\nFROM geo.cities\nLIMIT 1000', { table: 'geo.cities' });
  });

  it('groups a number as a text, so that it names the series', async () => {
    renderField({
      kind: 'time-series',
      helpKind: 'time-series',
      initial: { query: '', builder: { table: 'otel_logs', timeColumn: 'Timestamp' } },
    });

    fireEvent.mouseDown(screen.getByLabelText('Group by'));
    fireEvent.click(await screen.findByRole('option', { name: /^toString\(SeverityNumber\)/ }));

    expect(onChange.mock.lastCall?.[0]).toContain('  toString(SeverityNumber) AS SeverityNumber,');
    expect(onChange.mock.lastCall?.[1]).toMatchObject({ groupBy: ['toString(SeverityNumber)'] });
  });

  it('leaves the builder for SQL with its statement, and comes back to it as it was', () => {
    renderField({ initial: { query: LOGS_QUERY, builder: LOGS_BUILDER } });

    fireEvent.click(screen.getByRole('button', { name: 'SQL' }));
    expect(onChange).toHaveBeenLastCalledWith(LOGS_QUERY, undefined);
    expect(screen.getByLabelText('ClickHouse Query')).toHaveValue(LOGS_QUERY);

    fireEvent.click(screen.getByRole('button', { name: 'Builder' }));
    expect(onChange).toHaveBeenLastCalledWith(LOGS_QUERY, LOGS_BUILDER);
  });

  it('reads the SQL edited by hand into the builder', () => {
    renderField({ initial: { query: LOGS_QUERY, builder: LOGS_BUILDER } });

    fireEvent.click(screen.getByRole('button', { name: 'SQL' }));
    const edited = LOGS_QUERY.replace(
      '$__timeFilter(Timestamp)',
      "$__timeFilter(Timestamp)\n  AND Body ILIKE '%timeout%'",
    ).replace('LIMIT 1000', 'LIMIT 200');
    fireEvent.change(screen.getByLabelText('ClickHouse Query'), { target: { value: edited } });
    fireEvent.click(screen.getByRole('button', { name: 'Builder' }));

    expect(onChange).toHaveBeenLastCalledWith(edited, {
      ...LOGS_BUILDER,
      filters: [{ column: 'Body', operator: 'contains', value: 'timeout' }],
      limit: 200,
    });
    // The builder wrote the same statement: there is nothing to tell.
    expect(screen.queryByText(/wrote this query its own way/)).not.toBeInTheDocument();
  });

  it('tells when it writes the SQL its own way, which can be restored', () => {
    const sql = 'select count() as spans, ServiceName from otel_traces group by ServiceName';
    renderField({ kind: 'time-series', helpKind: 'table', initial: { query: sql } });

    fireEvent.click(screen.getByRole('button', { name: 'Builder' }));
    expect(onChange.mock.lastCall?.[1]).toEqual({
      table: 'otel_traces',
      format: 'table',
      aggregations: [{ function: 'count', alias: 'spans' }],
      groupBy: ['ServiceName'],
    });
    expect(screen.getByText(/wrote this query its own way/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Restore the SQL' }));
    expect(onChange).toHaveBeenLastCalledWith(sql, undefined);
  });

  it('stays on the SQL the builder can not write, and tells why', () => {
    const sql = 'SELECT count() FROM otel_traces WHERE a = 1 OR b = 2';
    renderField({ initial: { query: sql } });

    fireEvent.click(screen.getByRole('button', { name: 'Builder' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/The builder can not edit this query: conditions are joined with OR/)).toBeInTheDocument();

    // A new query can still be started in the builder: the SQL is kept until a table is selected.
    fireEvent.click(screen.getByRole('button', { name: 'Start a new query' }));
    expect(onChange).toHaveBeenLastCalledWith(sql, { table: '' });
  });

  it('starts a new query in the builder, on the OpenTelemetry table of the query', async () => {
    renderField({ initial: { query: '', builder: { table: '' } } });

    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.lastCall?.[1]).toMatchObject({ table: 'otel_logs', timeColumn: 'Timestamp' });
    expect(screen.getByRole('button', { name: 'Builder' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('starts a new time series query with the settings of the editor', () => {
    renderField({
      kind: 'time-series',
      helpKind: 'table',
      initialBuilder: { format: 'table' },
      initial: { query: '', builder: { table: '' } },
    });
    expect(onChange).toHaveBeenLastCalledWith('', { table: '', format: 'table' });
  });

  it('leaves a query of the builder that has a table as it is', () => {
    renderField({ initial: { query: LOGS_QUERY, builder: LOGS_BUILDER } });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('lays out the SQL written by hand', () => {
    renderField({ initial: { query: 'select a, b from t where x = 1 and y = 2' } });

    fireEvent.click(screen.getByRole('button', { name: 'Format' }));
    expect(onChange).toHaveBeenLastCalledWith('SELECT\n  a,\n  b\nFROM t\nWHERE x = 1\n  AND y = 2', undefined);
  });

  it('can not be edited when it is read-only', () => {
    renderField({ initial: { query: LOGS_QUERY, builder: LOGS_BUILDER }, isReadonly: true });

    expect(screen.getByRole('button', { name: 'SQL' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Add filter' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove filter' })).not.toBeInTheDocument();
  });
});
