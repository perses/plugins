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
  Chip,
  IconButton,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import ChevronDownIcon from 'mdi-material-ui/ChevronDown';
import ChevronRightIcon from 'mdi-material-ui/ChevronRight';
import type { ReactElement } from 'react';
import { useState } from 'react';

import { isArrayType } from '../../model/click-house-types';
import type { ColumnInfo, TableRef, TimeScope } from '../../model/schema';
import { columnExpression, isMapType, mapKeyExpression } from '../../model/schema';
import type { SchemaSource } from '../../model/use-schema';
import { useValues } from '../../model/use-schema';
import { formatRowCount } from '../../query-builder/builder-schema';

const MONOSPACE = 'Monaco, Menlo, "Ubuntu Mono", monospace';

/** Where the values of the columns are read from. */
export interface ValuesScope {
  source: SchemaSource;
  table: TableRef;
  time: TimeScope | undefined;
}

interface ValueCountsProps {
  scope: ValuesScope;
  /** Expression whose values are counted. */
  expression: string;
  /** What the values are, e.g. `values`. */
  noun: string;
  /** Expression reading what is behind a value: the values of a key of a map column. */
  detailExpression?: (value: string) => string;
}

interface ValueRowProps {
  scope: ValuesScope;
  value: string;
  rows: number;
  detailExpression?: (value: string) => string;
}

function ValueRow({ scope, value, rows, detailExpression }: ValueRowProps): ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const text = value === '' ? '(empty)' : value;

  return (
    <>
      <Stack direction="row" spacing={1} alignItems="baseline" sx={{ py: 0.25 }}>
        {detailExpression ? (
          <Link
            component="button"
            type="button"
            underline="hover"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
            sx={{ fontFamily: MONOSPACE, fontSize: 12, textAlign: 'left', overflowWrap: 'anywhere' }}
          >
            {text}
          </Link>
        ) : (
          <Typography sx={{ fontFamily: MONOSPACE, fontSize: 12, overflowWrap: 'anywhere' }}>{text}</Typography>
        )}
        <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
          {formatRowCount(rows)}
        </Typography>
      </Stack>
      {isOpen && detailExpression ? (
        <Box sx={{ pl: 2, borderLeft: 1, borderColor: 'divider' }}>
          <ValueCounts scope={scope} expression={detailExpression(value)} noun="values" />
        </Box>
      ) : null}
    </>
  );
}

function ValueCounts({ scope, expression, noun, detailExpression }: ValueCountsProps): ReactElement {
  const { data, error, isPending } = useValues(scope.source, scope.table, expression, scope.time);

  if (isPending) {
    return (
      <Typography variant="caption" color="text.secondary">
        Reading the {noun}…
      </Typography>
    );
  }
  if (error) {
    return (
      <Typography variant="caption" color="error">
        The {noun} could not be read. {error.message}
      </Typography>
    );
  }
  if (data.length === 0) {
    return (
      <Typography variant="caption" color="text.secondary">
        No rows{scope.time ? ' in the time range' : ''}.
      </Typography>
    );
  }
  return (
    <Box sx={{ maxHeight: 260, overflowY: 'auto' }}>
      <Typography variant="caption" color="text.secondary">
        Most frequent {noun}, with the number of rows holding them, among the first rows
        {scope.time ? ' of the time range' : ' of the table'}.
      </Typography>
      {data.map(({ value, rows }) => (
        <ValueRow key={value} scope={scope} value={value} rows={rows} detailExpression={detailExpression} />
      ))}
    </Box>
  );
}

interface ColumnRowProps {
  column: ColumnInfo;
  scope: ValuesScope;
}

function ColumnRow({ column, scope }: ColumnRowProps): ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const expression = columnExpression(column.name);
  const isMap = isMapType(column.type);
  const toggle = (): void => setIsOpen(!isOpen);

  // A map lists its keys, then the values of each key. An array lists its items.
  let values: ReactElement;
  if (isMap) {
    values = (
      <ValueCounts
        scope={scope}
        expression={`arrayJoin(mapKeys(${expression}))`}
        noun="keys"
        detailExpression={(key) => mapKeyExpression(column.name, key)}
      />
    );
  } else if (isArrayType(column.type)) {
    values = <ValueCounts scope={scope} expression={`arrayJoin(${expression})`} noun="items" />;
  } else {
    values = <ValueCounts scope={scope} expression={expression} noun="values" />;
  }

  return (
    <>
      <TableRow hover>
        <TableCell padding="checkbox">
          <IconButton
            size="small"
            aria-label={`${isOpen ? 'Hide' : 'Show'} the ${isMap ? 'keys' : 'values'} of ${column.name}`}
            aria-expanded={isOpen}
            onClick={toggle}
          >
            {isOpen ? <ChevronDownIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
          </IconButton>
        </TableCell>
        <TableCell>
          <Link
            component="button"
            type="button"
            underline="hover"
            color="inherit"
            onClick={toggle}
            sx={{ fontFamily: MONOSPACE, fontSize: 12, textAlign: 'left', overflowWrap: 'anywhere' }}
          >
            {column.name}
          </Link>
        </TableCell>
        <TableCell sx={{ fontFamily: MONOSPACE, fontSize: 12, color: 'text.secondary', overflowWrap: 'anywhere' }}>
          {column.type}
        </TableCell>
        <TableCell>
          <Stack direction="row" spacing={0.5}>
            {column.isInSortingKey ? <Chip size="small" variant="outlined" label="Sorting key" /> : null}
            {column.isInPartitionKey ? <Chip size="small" variant="outlined" label="Partition key" /> : null}
          </Stack>
        </TableCell>
        <TableCell sx={{ color: 'text.secondary' }}>{column.comment}</TableCell>
      </TableRow>
      {isOpen ? (
        <TableRow>
          <TableCell />
          <TableCell colSpan={4}>{values}</TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

export interface ColumnsTableProps {
  columns: ColumnInfo[];
  scope: ValuesScope;
}

/**
 * ColumnsTable lists the columns of a table. A column unfolds to show its most frequent values, and a map column,
 * such as the attributes of OpenTelemetry, its keys and their values: what a query can filter on and group by.
 */
export function ColumnsTable({ columns, scope }: ColumnsTableProps): ReactElement {
  return (
    <TableContainer>
      <Table size="small" aria-label="Columns of the table">
        <TableHead>
          <TableRow>
            <TableCell />
            <TableCell>Column</TableCell>
            <TableCell>Type</TableCell>
            <TableCell>Key</TableCell>
            <TableCell>Comment</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {columns.map((column) => (
            <ColumnRow key={column.name} column={column} scope={scope} />
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
