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
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { ErrorAlert } from '@perses-dev/components';
import type { ReactElement } from 'react';

import { useSampleRows } from '../../model/use-schema';
import { toText } from '../../model/values';
import type { ValuesScope } from './ColumnsTable';

const SAMPLE_SIZE = 50;
const MONOSPACE = 'Monaco, Menlo, "Ubuntu Mono", monospace';

interface KeyedRow {
  key: string;
  row: unknown[];
}

// Rows have no identifier: they are told apart by their content, and equal rows by their rank.
function keyRows(rows: unknown[][]): KeyedRow[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const content = JSON.stringify(row);
    const rank = seen.get(content) ?? 0;
    seen.set(content, rank + 1);
    return { key: `${rank}:${content}`, row };
  });
}

export interface SampleRowsProps {
  scope: ValuesScope;
}

/** SampleRows shows a few rows of a table as they are stored: the most recent ones when it has a time column. */
export function SampleRows({ scope }: SampleRowsProps): ReactElement {
  const { data, error, isPending } = useSampleRows(scope.source, scope.table, scope.time, SAMPLE_SIZE);

  if (isPending) {
    return <LinearProgress aria-label="Reading the rows of the table" />;
  }
  if (error) {
    return <ErrorAlert error={error} />;
  }
  if (data.rows.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
        The table has no rows{scope.time ? ' in the time range' : ''}.
      </Typography>
    );
  }

  return (
    <TableContainer sx={{ maxHeight: 560 }}>
      <Table size="small" stickyHeader aria-label="Rows of the table">
        <TableHead>
          <TableRow>
            {data.columns.map((column) => (
              <TableCell key={column.name} sx={{ whiteSpace: 'nowrap' }}>
                {column.name}
                <Typography component="div" variant="caption" color="text.secondary">
                  {column.type}
                </Typography>
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {keyRows(data.rows).map(({ key, row }) => (
            <TableRow key={key} hover>
              {data.columns.map((column, columnIndex) => {
                const text = toText(row[columnIndex]);
                return (
                  <TableCell
                    key={column.name}
                    title={text}
                    sx={{
                      fontFamily: MONOSPACE,
                      fontSize: 12,
                      maxWidth: 360,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {text}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
