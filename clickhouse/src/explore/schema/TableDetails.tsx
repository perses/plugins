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

import { Box, Button, Chip, LinearProgress, Stack, Tab, Tabs, Typography } from '@mui/material';
import { ErrorAlert, formatValue } from '@perses-dev/components';
import type { ReactElement } from 'react';
import { useState } from 'react';

import type { ColumnInfo, Signal, TableInfo } from '../../model/schema';
import { columnExpression, detectSignal, detectTimeColumn, tableQueryName } from '../../model/schema';
import { isTableName } from '../../model/sql';
import type { SchemaSource } from '../../model/use-schema';
import { useColumns, useTimeScope } from '../../model/use-schema';
import { formatRowCount } from '../../query-builder/builder-schema';
import type { ValuesScope } from './ColumnsTable';
import { ColumnsTable } from './ColumnsTable';
import type { QueryTab } from './open-query';
import { queryTabs } from './open-query';
import { SampleRows } from './SampleRows';

type DetailsTab = 'columns' | 'rows';

const SIGNAL_LABELS: Record<Signal, string> = {
  logs: 'OpenTelemetry logs',
  traces: 'OpenTelemetry traces',
  metrics: 'OpenTelemetry metrics',
  profiles: 'OpenTelemetry profiles',
};

const QUERY_LABELS: Record<QueryTab, string> = {
  traces: 'Search traces',
  profiles: 'Show profiles',
  logs: 'Browse rows',
  graph: 'Graph over time',
  table: 'Summarize in a table',
};

export interface TableDetailsProps {
  source: SchemaSource;
  table: TableInfo;
  /** Opens a tab of the explorer with a query reading the table. */
  onQuery: (tab: QueryTab, table: string, columns: ColumnInfo[]) => void;
}

/**
 * TableDetails describes a table: its columns, with their values, and its most recent rows. It opens the tabs of the
 * explorer with a first query on the table.
 */
export function TableDetails({ source, table, onQuery }: TableDetailsProps): ReactElement {
  const [tab, setTab] = useState<DetailsTab>('columns');
  const columns = useColumns(source, table);
  const timeColumn = columns.data ? detectTimeColumn(columns.data) : undefined;
  const time = useTimeScope(timeColumn === undefined ? undefined : columnExpression(timeColumn));
  const signal = columns.data ? detectSignal(columns.data) : undefined;
  const scope: ValuesScope = { source, table, time };
  const queryName = tableQueryName(table);
  // The query builder names tables as they are, without quoting them.
  const canQuery = isTableName(queryName);

  return (
    <Stack spacing={1.5} sx={{ minWidth: 0, flex: 1 }}>
      <Stack spacing={0.5}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <Typography variant="h3" sx={{ overflowWrap: 'anywhere' }}>
            {table.database}.{table.name}
          </Typography>
          {signal ? <Chip size="small" color="primary" variant="outlined" label={SIGNAL_LABELS[signal]} /> : null}
          <Chip size="small" variant="outlined" label={table.engine} />
          {table.rows === undefined ? null : (
            <Chip size="small" variant="outlined" label={`${formatRowCount(table.rows)} rows`} />
          )}
          {table.bytes === undefined ? null : (
            <Chip size="small" variant="outlined" label={formatValue(table.bytes, { unit: 'bytes' })} />
          )}
        </Stack>
        {table.comment ? <Typography variant="body2">{table.comment}</Typography> : null}
        {table.sortingKey ? (
          <Typography variant="caption" color="text.secondary">
            Sorted by {table.sortingKey}
          </Typography>
        ) : null}
      </Stack>
      {columns.data && canQuery ? (
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <Typography variant="body2" color="text.secondary">
            Query this table:
          </Typography>
          {queryTabs(columns.data).map((queryTab) => (
            <Button
              key={queryTab}
              size="small"
              variant="outlined"
              onClick={() => onQuery(queryTab, queryName, columns.data)}
            >
              {QUERY_LABELS[queryTab]}
            </Button>
          ))}
        </Stack>
      ) : null}
      <Tabs
        value={tab}
        onChange={(_event, next: DetailsTab) => setTab(next)}
        sx={{ borderBottom: 1, borderColor: 'divider', minHeight: 36 }}
      >
        <Tab value="columns" label={`Columns${columns.data ? ` (${columns.data.length})` : ''}`} />
        <Tab value="rows" label="Rows" />
      </Tabs>
      {columns.isPending ? <LinearProgress aria-label="Reading the columns of the table" /> : null}
      {columns.error ? <ErrorAlert error={columns.error} /> : null}
      {columns.data ? (
        <Box>
          <Typography variant="caption" color="text.secondary">
            {time
              ? `Values and rows are read from the time range, on the "${timeColumn}" column.`
              : 'The table has no time column: values and rows are read whatever the time range.'}
          </Typography>
          {tab === 'columns' ? <ColumnsTable columns={columns.data} scope={scope} /> : <SampleRows scope={scope} />}
        </Box>
      ) : null}
    </Stack>
  );
}
