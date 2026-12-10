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

import { Alert, Box, LinearProgress, Stack, Typography } from '@mui/material';
import type { TableColumnConfig, TableProps } from '@perses-dev/components';
import { ErrorAlert, Table } from '@perses-dev/components';
import { useAllVariableValues, useDatasourceStore, useTimeRange } from '@perses-dev/plugin-system';
import type { QueryDefinition } from '@perses-dev/spec';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQueries } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { useResizeObserver } from 'use-resize-observer';

import type { ClickHouseQueryResponse } from '../model/click-house-client';
import { MAX_ROWS } from '../model/click-house-client';
import { isNumericType } from '../model/click-house-types';
import type { ExecutedQuery } from '../model/execute-query';
import { executeQuery, queryDependencies } from '../model/execute-query';
import { toNumber, toText } from '../model/values';
import type { ClickHouseTimeSeriesQuerySpec } from '../queries/click-house-time-series-query/click-house-query-types';

type Row = Record<string, string | number | null>;
type SortingState = NonNullable<TableProps<Row>['sorting']>;

export interface ResultTableData {
  columns: Array<TableColumnConfig<Row>>;
  rows: Row[];
}

// Columns are told apart by their position: a result may return two columns of the same name.
function columnKey(index: number): string {
  return `c${index}`;
}

/**
 * toResultTable lays out the result of a query as ClickHouse returns it: its columns in the order of the SELECT,
 * named like in the result, and its rows in the order of the query.
 */
export function toResultTable(response: Pick<ClickHouseQueryResponse, 'columns' | 'rows'>): ResultTableData {
  const numeric = response.columns.map((column) => isNumericType(column.type));
  const columns = response.columns.map((column, index): TableColumnConfig<Row> => ({
    accessorKey: columnKey(index),
    header: column.name,
    headerDescription: column.type,
    align: 'left',
    enableSorting: true,
  }));
  const rows = response.rows.map((values) => {
    const row: Row = {};
    for (let index = 0; index < response.columns.length; index++) {
      row[columnKey(index)] = cellValue(values[index], numeric[index] === true);
    }
    return row;
  });
  return { columns, rows };
}

// Numbers stay numbers, so that sorting a column compares them as numbers.
function cellValue(value: unknown, isNumeric: boolean): string | number | null {
  if (isNumeric) return toNumber(value);
  return value === null || value === undefined ? null : toText(value);
}

const NO_SORTING: SortingState = [];

interface ResultProps {
  title?: string;
  height: number;
  result: UseQueryResult<ExecutedQuery, Error>;
}

function Result({ title, height, result }: ResultProps): ReactElement {
  const { width, ref } = useResizeObserver();
  // The rows come in the order of the query: they are only sorted once a column header is clicked.
  const [sorting, setSorting] = useState<SortingState>(NO_SORTING);
  const { data, error, isFetching } = result;
  const table = data ? toResultTable(data) : undefined;

  let content: ReactElement | null = null;
  if (error) {
    content = <ErrorAlert error={error} />;
  } else if (table && table.rows.length === 0) {
    content = (
      <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
        The query returns no rows.
      </Typography>
    );
  } else if (table && width !== undefined) {
    content = (
      <Table
        data={table.rows}
        columns={table.columns}
        height={height}
        width={width}
        density="compact"
        sorting={sorting}
        onSortingChange={setSorting}
        defaultColumnConfig={{ enableResizing: true }}
      />
    );
  }

  return (
    <Stack gap={0.5}>
      {title ? <Typography variant="subtitle2">{title}</Typography> : null}
      {isFetching ? <LinearProgress aria-label="Running the query" /> : null}
      {data?.truncated ? <Alert severity="warning">Results were truncated to the first {MAX_ROWS} rows.</Alert> : null}
      <Box ref={ref}>{content}</Box>
    </Stack>
  );
}

export interface QueryResultTablesProps {
  queries: QueryDefinition[];
  /** Height of the tables: shared between them when there are several queries. */
  height: number;
  /** Number of times the queries were run: running them again reads them again. */
  runs: number;
}

/**
 * QueryResultTables shows the result of each query as a table, exactly as ClickHouse returns it: unlike a table
 * panel, it does not go through time series, which name the values "value" and lose the order of the columns.
 */
export function QueryResultTables({ queries, height, runs }: QueryResultTablesProps): ReactElement | null {
  const datasourceStore = useDatasourceStore();
  const specs = queries.map((query) => query.spec.plugin.spec as Partial<ClickHouseTimeSeriesQuerySpec>);
  const variableNames = [...new Set(specs.flatMap((spec) => queryDependencies(spec.datasource, spec.query).variables))];
  const variableState = useAllVariableValues(variableNames);
  const { absoluteTimeRange } = useTimeRange();
  const variableValues = variableNames.map((name) => variableState[name]?.value ?? null);

  const results = useQueries({
    queries: specs.map((spec) => ({
      queryKey: [
        'clickhouse-explorer-table',
        spec.datasource ?? null,
        spec.query ?? '',
        absoluteTimeRange.start.getTime(),
        absoluteTimeRange.end.getTime(),
        variableValues,
        runs,
      ],
      queryFn: ({ signal }: { signal: AbortSignal }): Promise<ExecutedQuery> =>
        executeQuery(
          { datasource: spec.datasource, query: spec.query ?? '' },
          {
            datasourceStore,
            variableState,
            timeRange: absoluteTimeRange,
            comment: 'perses:explorer-table',
          },
          signal,
        ),
      enabled: Boolean(spec.query?.trim()),
      retry: false,
    })),
  });

  // The queries have no identifier: they are named after their position, like in the editor.
  const shown = results
    .map((result, index) => ({ name: `Query #${index + 1}`, result, isWritten: Boolean(specs[index]?.query?.trim()) }))
    .filter(({ isWritten }) => isWritten);
  if (shown.length === 0) return null;
  const several = specs.length > 1;
  const tableHeight = shown.length > 1 ? Math.max(240, Math.floor(height / shown.length)) : height;

  return (
    <Stack gap={2}>
      {shown.map(({ name, result }) => (
        <Result key={name} title={several ? name : undefined} height={tableHeight} result={result} />
      ))}
    </Stack>
  );
}
