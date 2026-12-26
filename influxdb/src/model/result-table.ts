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

import { parseFluxRecords } from './parse-flux-csv';
import { assertNoStatementError, truncationWarning } from './parse-influxql';
import type { InfluxDBResult } from './run-influxdb-query';

export interface ResultTable {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  /** Why the rows are not all of the result. */
  warning?: string;
}

function fromRecords(rows: Array<Record<string, unknown>>): ResultTable {
  return { columns: Array.from(new Set(rows.flatMap((row) => Object.keys(row)))), rows };
}

/** The result of a query as one table, with the columns the database returns. */
export function toResultTable(result: InfluxDBResult): ResultTable {
  switch (result.language) {
    case 'sql':
      return fromRecords(result.response);
    case 'flux': {
      const records = parseFluxRecords(result.response);
      const table = fromRecords(records);
      // The first column of the annotated CSV has no name and no content
      return { ...table, columns: table.columns.filter((column) => column !== '') };
    }
    case 'influxql': {
      assertNoStatementError(result.response);
      const table = fromRecords(
        (result.response.results ?? []).flatMap(({ series = [] }) =>
          series.flatMap(({ name, columns, values = [], tags = {} }) =>
            values.map((row) => {
              const cells = Object.fromEntries(
                columns.map((column, index) => [
                  column,
                  column === 'time' && typeof row[index] === 'number' ? new Date(row[index]).toISOString() : row[index],
                ]),
              );
              return { name, ...tags, ...cells };
            }),
          ),
        ),
      );
      return { ...table, warning: truncationWarning(result.response) };
    }
  }
}
