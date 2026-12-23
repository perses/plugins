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

import { MenuItem, Stack, TextField } from '@mui/material';
import type { DatasourceSelectProps, OptionsEditorProps } from '@perses-dev/plugin-system';
import { DatasourceSelect, isVariableDatasource } from '@perses-dev/plugin-system';
import type { ReactElement } from 'react';

import type { SQLTimeFormat } from '../../model/replace-sql-builtin-variables';
import type { SQLTimeSeriesQuerySpec } from './sql-time-series-query-types';

const TIME_FORMATS: Array<{ value: SQLTimeFormat; label: string }> = [
  { value: 'iso8601', label: 'Date and time' },
  { value: 'unix', label: 'Unix (seconds)' },
  { value: 'unix_ms', label: 'Unix (milliseconds)' },
];

export function SQLTimeSeriesQueryEditor({
  value,
  onChange,
}: OptionsEditorProps<SQLTimeSeriesQuerySpec>): ReactElement {
  const handleDatasourceChange: DatasourceSelectProps['onChange'] = (selection) => {
    if (isVariableDatasource(selection) || selection.kind === 'SQLDatasource') {
      onChange({ ...value, datasource: selection });
    }
  };

  return (
    <Stack spacing={2}>
      <DatasourceSelect
        datasourcePluginKind="SQLDatasource"
        value={value?.datasource || { kind: 'SQLDatasource' }}
        onChange={handleDatasourceChange}
        label="SQL Datasource"
      />

      <TextField
        fullWidth
        multiline
        rows={6}
        label="SQL Query"
        placeholder="SELECT time, value FROM metrics WHERE $__timeFilter(time)"
        value={value.query || ''}
        onChange={(e) => onChange({ ...value, query: e.target.value })}
        helperText="Available macros: $__timeFrom, $__timeTo, $__timeFilter(column), $__interval, $__interval_ms"
      />

      <TextField
        fullWidth
        label="Time Column"
        placeholder="time"
        value={value.timeColumn || ''}
        onChange={(e) => onChange({ ...value, timeColumn: e.target.value })}
        helperText="Name of the timestamp column in the result set (default: auto-detect)"
      />

      <TextField
        select
        fullWidth
        label="Time Format"
        value={value.timeFormat ?? 'iso8601'}
        onChange={(e) => onChange({ ...value, timeFormat: e.target.value as SQLTimeFormat })}
        helperText="How the time column stores its values. The time macros are written the same way."
      >
        {TIME_FORMATS.map((format) => (
          <MenuItem key={format.value} value={format.value}>
            {format.label}
          </MenuItem>
        ))}
      </TextField>

      <TextField
        fullWidth
        type="number"
        label="Min Step (seconds)"
        placeholder="15"
        value={value.minStep || ''}
        onChange={(e) => onChange({ ...value, minStep: parseInt(e.target.value, 10) || undefined })}
        helperText="Minimum interval for data aggregation"
      />
    </Stack>
  );
}
