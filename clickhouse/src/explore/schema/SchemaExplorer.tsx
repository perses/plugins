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

import {
  Box,
  LinearProgress,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { ErrorAlert } from '@perses-dev/components';
import { useExplorerManagerContext } from '@perses-dev/explore';
import type { ReactElement } from 'react';
import { useState } from 'react';

import { ClickHouseDatasourceSelect } from '../../components/ClickHouseDatasourceSelect';
import type { ColumnInfo, TableInfo } from '../../model/schema';
import { useSchemaSource, useTables } from '../../model/use-schema';
import { formatRowCount } from '../../query-builder/builder-schema';
import type { ClickHouseExplorerQueryParams, SchemaSelection } from '../links';
import type { QueryTab } from './open-query';
import { openTableQuery } from './open-query';
import { TableDetails } from './TableDetails';

const NO_SELECTION: SchemaSelection = {};
const NO_TABLES: TableInfo[] = [];
const LIST_WIDTH = 320;
const LIST_HEIGHT = 720;

function tableSummary(table: TableInfo): string {
  return table.rows === undefined ? table.engine : `${table.engine} · ${formatRowCount(table.rows)} rows`;
}

/**
 * SchemaExplorer browses what a ClickHouse datasource holds: its databases, their tables, the columns of a table
 * with their values, and its rows. Queries can not be written without knowing them.
 */
export function SchemaExplorer(): ReactElement {
  const { data, setData } = useExplorerManagerContext<ClickHouseExplorerQueryParams>();
  const selection = data.schema ?? NO_SELECTION;
  const [search, setSearch] = useState('');
  const source = useSchemaSource(selection.datasource);
  const tables = useTables(source);

  const allTables = tables.data ?? NO_TABLES;
  const databases = [...new Set(allTables.map((table) => table.database))];
  // The database of the datasource comes first in the list of the tables.
  const database =
    selection.database !== undefined && databases.includes(selection.database) ? selection.database : databases[0];
  const needle = search.trim().toLowerCase();
  const listed = allTables.filter((table) => table.database === database && table.name.toLowerCase().includes(needle));
  const selected = allTables.find((table) => table.database === database && table.name === selection.table);

  const select = (next: SchemaSelection): void => setData({ ...data, schema: next });

  const handleQuery = (tab: QueryTab, table: string, columns: ColumnInfo[]): void => {
    setData(openTableQuery(data, tab, table, columns, selection.datasource));
  };

  return (
    <Stack gap={2}>
      <Stack direction="row" gap={2} flexWrap="wrap">
        <Box sx={{ width: LIST_WIDTH }}>
          <ClickHouseDatasourceSelect
            value={selection.datasource}
            // The tables of another datasource are other ones.
            onChange={(datasource) => select({ datasource })}
          />
        </Box>
        <TextField
          select
          size="small"
          label="Database"
          value={database ?? ''}
          onChange={(event) => select({ datasource: selection.datasource, database: event.target.value })}
          disabled={databases.length === 0}
          sx={{ width: 240 }}
        >
          {databases.map((name) => (
            <MenuItem key={name} value={name}>
              {name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          label="Search tables"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          sx={{ width: 240 }}
        />
      </Stack>
      {tables.isPending ? <LinearProgress aria-label="Listing the tables of the datasource" /> : null}
      {tables.error ? <ErrorAlert error={tables.error} /> : null}
      {tables.isSuccess && allTables.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          The user of the datasource can not read any table.
        </Typography>
      ) : null}
      {allTables.length > 0 ? (
        <Stack direction="row" gap={2} alignItems="flex-start">
          <List
            dense
            disablePadding
            aria-label={`Tables of ${database}`}
            sx={{
              width: LIST_WIDTH,
              flexShrink: 0,
              maxHeight: LIST_HEIGHT,
              overflowY: 'auto',
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
            }}
          >
            {listed.map((table) => (
              <ListItemButton
                key={table.name}
                selected={table === selected}
                onClick={() => select({ datasource: selection.datasource, database, table: table.name })}
              >
                <ListItemText
                  primary={table.name}
                  secondary={tableSummary(table)}
                  slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } } }}
                />
              </ListItemButton>
            ))}
            {listed.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
                No table matches.
              </Typography>
            ) : null}
          </List>
          {selected ? (
            // A table is described from scratch: the tabs and the unfolded columns are the ones of the previous one.
            <TableDetails
              key={`${selected.database}.${selected.name}`}
              source={source}
              table={selected}
              onQuery={handleQuery}
            />
          ) : (
            <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
              Select a table to see its columns, their values and its rows.
            </Typography>
          )}
        </Stack>
      ) : null}
    </Stack>
  );
}
