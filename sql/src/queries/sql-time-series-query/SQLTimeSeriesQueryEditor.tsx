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
import { createModEnterHandler } from '@perses-dev/dashboards';
import type { DatasourceSelectProps, OptionsEditorProps } from '@perses-dev/plugin-system';
import { DatasourceSelect, isVariableDatasource } from '@perses-dev/plugin-system';
import type { ChangeEvent, KeyboardEvent, ReactElement } from 'react';
import { useState } from 'react';

import type { SQLTimeFormat } from '../../model/replace-sql-builtin-variables';
import type { SQLTimeSeriesQuerySpec } from './sql-time-series-query-types';

const TIME_FORMATS: Array<{ value: SQLTimeFormat; label: string }> = [
  { value: 'iso8601', label: 'Date and time' },
  { value: 'unix', label: 'Unix (seconds)' },
  { value: 'unix_ms', label: 'Unix (milliseconds)' },
];

interface DraftProps {
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

// The preview of a panel runs the query on every change, so a typed text is only handed on once the field is left or
// Ctrl/Cmd+Enter is pressed
function useDraft(saved: string, save: (text: string) => void, normalize?: (text: string) => string): DraftProps {
  const [draft, setDraft] = useState(saved);
  const [lastSaved, setLastSaved] = useState(saved);
  if (saved !== lastSaved) {
    setDraft(saved);
    setLastSaved(saved);
  }

  const commit = (): void => {
    const next = normalize ? normalize(draft) : draft;
    setDraft(next);
    if (next !== saved) {
      save(next);
    }
  };

  return {
    value: draft,
    onChange: (event) => setDraft(event.target.value),
    onBlur: commit,
    onKeyDown: createModEnterHandler(commit),
  };
}

// Anything but a positive number of seconds leaves the step unset
function normalizeMinStep(text: string): string {
  const seconds = parseInt(text, 10);
  return seconds > 0 ? String(seconds) : '';
}

export function SQLTimeSeriesQueryEditor({
  value,
  onChange,
  isReadonly,
}: OptionsEditorProps<SQLTimeSeriesQuerySpec>): ReactElement {
  const handleDatasourceChange: DatasourceSelectProps['onChange'] = (selection) => {
    if (isVariableDatasource(selection) || selection.kind === 'SQLDatasource') {
      onChange({ ...value, datasource: selection });
    }
  };

  const query = useDraft(value.query || '', (text) => onChange({ ...value, query: text }));
  const timeColumn = useDraft(value.timeColumn || '', (text) => onChange({ ...value, timeColumn: text || undefined }));
  const minStep = useDraft(
    String(value.minStep || ''),
    (text) => onChange({ ...value, minStep: text ? Number(text) : undefined }),
    normalizeMinStep,
  );

  const inputProps = { input: { readOnly: isReadonly } };

  return (
    <Stack spacing={2}>
      <DatasourceSelect
        datasourcePluginKind="SQLDatasource"
        value={value?.datasource || { kind: 'SQLDatasource' }}
        onChange={handleDatasourceChange}
        label="SQL Datasource"
        readOnly={isReadonly}
      />

      <TextField
        fullWidth
        multiline
        rows={6}
        label="SQL Query"
        placeholder="SELECT time, value FROM metrics WHERE $__timeFilter(time)"
        {...query}
        helperText="Available macros: $__timeFrom, $__timeTo, $__timeFilter(column), $__interval, $__interval_ms"
        slotProps={inputProps}
      />

      <TextField
        fullWidth
        label="Time Column"
        placeholder="time"
        {...timeColumn}
        helperText="Name of the timestamp column in the result set (default: auto-detect)"
        slotProps={inputProps}
      />

      <TextField
        select
        fullWidth
        label="Time Format"
        value={value.timeFormat ?? 'iso8601'}
        onChange={(e) => onChange({ ...value, timeFormat: e.target.value as SQLTimeFormat })}
        helperText="How the time column stores its values. The time macros are written the same way."
        slotProps={inputProps}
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
        {...minStep}
        helperText="Minimum interval for data aggregation"
        slotProps={inputProps}
      />
    </Stack>
  );
}
