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

import { Alert, Box, Stack, Typography } from '@mui/material';
import { Table } from '@perses-dev/components';
import type { TableProps } from '@perses-dev/components';
import { useAllVariableValues, useDatasourceStore, useTimeRange } from '@perses-dev/plugin-system';
import type { QueryDefinition } from '@perses-dev/spec';
import { useQueries } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { useResizeObserver } from 'use-resize-observer';

import { toResultTable } from '../model/result-table';
import type { ResultTable } from '../model/result-table';
import { runInfluxDBQuery } from '../model/run-influxdb-query';
import type { InfluxDBTimeSeriesQuerySpec } from '../queries/influxdb-time-series-query/influxdb-time-series-query-types';

type Row = Record<string, unknown>;

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export interface RawTableProps {
  table: ResultTable;
  height: number;
}

/** Sortable table of one query result. */
function RawTable({ table, height }: RawTableProps): ReactElement {
  const { width, ref: boxRef } = useResizeObserver();
  const [sorting, setSorting] = useState<NonNullable<TableProps<Row>['sorting']>>([]);

  // The columns are addressed by their position, as a name can hold a dot, which the table reads as a path
  const columns: TableProps<Row>['columns'] = table.columns.map((name, index) => ({
    accessorKey: String(index),
    header: name,
    enableSorting: true,
    cell: ({ getValue }): string => formatCell(getValue()),
  }));
  const data = table.rows.map((row) =>
    Object.fromEntries(table.columns.map((name, index) => [String(index), row[name]])),
  );

  return (
    <Box ref={boxRef} height={height}>
      <Table
        height={height}
        width={width ?? 0}
        columns={columns}
        data={data}
        density="compact"
        sorting={sorting}
        onSortingChange={setSorting}
      />
    </Box>
  );
}

export interface InfluxDBExplorerTableProps {
  queries: QueryDefinition[];
  /** Height shared by the tables of all queries */
  height: number;
}

/** Shows the results of the queries with their columns as the database returns them, which needs no time column. */
export function InfluxDBExplorerTable({ queries, height }: InfluxDBExplorerTableProps): ReactElement {
  const { absoluteTimeRange: timeRange } = useTimeRange();
  const datasourceStore = useDatasourceStore();
  const variableState = useAllVariableValues();

  const specs = queries
    .map(({ spec }) => spec.plugin.spec as unknown as InfluxDBTimeSeriesQuerySpec)
    .filter((spec) => Boolean(spec.query));

  // The keys start like the ones of the other queries, which a refresh of the time range invalidates
  const results = useQueries({
    queries: specs.map((spec) => ({
      queryKey: ['query', 'InfluxDBExplorerTable', spec, timeRange],
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<ResultTable> =>
        toResultTable(await runInfluxDBQuery(spec, { timeRange, datasourceStore, variableState }, signal)),
    })),
  });

  return (
    <Stack gap={2}>
      {results.map(({ data, error, isLoading }, index) => (
        // Two queries can be the same, so their position is part of the key
        <Box key={JSON.stringify([index, specs[index]])}>
          {results.length > 1 && <Typography variant="subtitle2">Query #{index + 1}</Typography>}
          {error && <Alert severity="error">{error.message}</Alert>}
          {data?.warning && <Alert severity="warning">{data.warning}</Alert>}
          {isLoading && <Typography>Loading...</Typography>}
          {data && data.rows.length === 0 && <Typography>No data</Typography>}
          {data && data.rows.length > 0 && <RawTable table={data} height={height / results.length} />}
        </Box>
      ))}
    </Stack>
  );
}
