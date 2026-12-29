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
import { DatasourceSelect, useDatasourceClient, useDatasourceSelectValueToSelector } from '@perses-dev/plugin-system';
import type { ChangeEvent, KeyboardEvent, ReactElement } from 'react';
import { useState } from 'react';

import type { InfluxDBClient } from '../../datasources/influxdb-datasource/influxdb-datasource-types';
import { DATASOURCE_KIND, DEFAULT_DATASOURCE } from '../constants';
import type { InfluxDBQueryLanguage, InfluxDBTimeSeriesQuerySpec } from './influxdb-time-series-query-types';

const PLACEHOLDERS: Record<InfluxDBQueryLanguage, string> = {
  influxql: 'SELECT mean("value") FROM "cpu" WHERE $__timeFilter(time) GROUP BY time($__interval), "host"',
  sql: 'SELECT time, host, value FROM cpu WHERE $__timeFilter(time) ORDER BY time',
  flux: 'from(bucket: "mybucket") |> range(start: $__timeFrom, stop: $__timeTo)',
};

interface DraftProps {
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

// A list of names typed as comma separated text, empty entries are dropped
function parseList(text: string): string[] {
  return text
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
}

// Anything but a positive number of seconds leaves the step unset
function toSeconds(text: string): number | undefined {
  const seconds = parseInt(text, 10);
  return seconds > 0 ? seconds : undefined;
}

function toList(text: string): string[] | undefined {
  const names = parseList(text);
  return names.length > 0 ? names : undefined;
}

// The preview of a panel runs the query on every change, so a typed text is only handed on once the field is left or
// Ctrl/Cmd+Enter is pressed. The optional `normalize` turns the typed text into the text which is kept: a value which
// is not accepted does not stay in the field while the saved query does not have it.
function useDraft(saved: string, save: (text: string) => void, normalize?: (text: string) => string): DraftProps {
  const [draft, setDraft] = useState(saved);
  const [lastSaved, setLastSaved] = useState(saved);
  if (saved !== lastSaved) {
    setDraft(saved);
    setLastSaved(saved);
  }

  const commit = (): void => {
    const text = normalize ? normalize(draft) : draft;
    setDraft(text);
    if (text !== saved) save(text);
  };

  return {
    value: draft,
    onChange: (event) => setDraft(event.target.value),
    onBlur: commit,
    onKeyDown: createModEnterHandler(commit),
  };
}

/** Settings of an InfluxDB time series query. Typed text is saved on blur or with Ctrl/Cmd+Enter. */
export function InfluxDBTimeSeriesQueryEditor({
  value,
  onChange,
  isReadonly,
}: OptionsEditorProps<InfluxDBTimeSeriesQuerySpec>): ReactElement {
  const selector = useDatasourceSelectValueToSelector(value.datasource ?? DEFAULT_DATASOURCE, DATASOURCE_KIND);
  const { data: client } = useDatasourceClient<InfluxDBClient>(selector);
  // The language the query runs in: the chosen one, or else the default of the datasource
  const language = value.queryLanguage ?? (client?.version === 'v1' ? 'influxql' : 'sql');

  const handleDatasourceChange: DatasourceSelectProps['onChange'] = (datasource) => {
    onChange({ ...value, datasource });
  };

  const query = useDraft(value.query ?? '', (text) => onChange({ ...value, query: text }));
  const legend = useDraft(value.seriesNameFormat ?? '', (text) =>
    onChange({ ...value, seriesNameFormat: text || undefined }),
  );
  const timeColumn = useDraft(value.timeColumn ?? '', (text) => onChange({ ...value, timeColumn: text || undefined }));
  const minStep = useDraft(
    String(value.minStep ?? ''),
    (text) => onChange({ ...value, minStep: toSeconds(text) }),
    (text) => String(toSeconds(text) ?? ''),
  );
  const valueColumns = useDraft(
    (value.valueColumns ?? []).join(', '),
    (text) => onChange({ ...value, valueColumns: toList(text) }),
    (text) => parseList(text).join(', '),
  );
  const labelColumns = useDraft(
    (value.labelColumns ?? []).join(', '),
    (text) => onChange({ ...value, labelColumns: toList(text) }),
    (text) => parseList(text).join(', '),
  );

  const inputProps = { input: { readOnly: isReadonly } };

  return (
    <Stack gap={2} sx={{ width: '100%' }}>
      <DatasourceSelect
        label="InfluxDB Datasource"
        value={value.datasource ?? DEFAULT_DATASOURCE}
        onChange={handleDatasourceChange}
        datasourcePluginKind={DATASOURCE_KIND}
        readOnly={isReadonly}
        notched
      />
      <TextField
        select
        label="Query Language"
        value={value.queryLanguage ?? ''}
        onChange={(e) =>
          onChange({ ...value, queryLanguage: (e.target.value || undefined) as InfluxDBQueryLanguage | undefined })
        }
        slotProps={{ ...inputProps, select: { displayEmpty: true }, inputLabel: { shrink: true } }}
        fullWidth
      >
        <MenuItem value="">Default of the datasource (v1: InfluxQL, v3: SQL)</MenuItem>
        <MenuItem value="influxql">InfluxQL</MenuItem>
        <MenuItem value="sql">SQL (v3)</MenuItem>
        <MenuItem value="flux">Flux (InfluxDB 2.x)</MenuItem>
      </TextField>
      <TextField
        label="Query"
        placeholder={PLACEHOLDERS[language]}
        {...query}
        helperText="Available macros: $__timeFrom, $__timeTo, $__timeFilter(column), $__interval, $__interval_ms"
        slotProps={inputProps}
        multiline
        minRows={4}
        fullWidth
      />
      <TextField label="Legend" placeholder="e.g. {{host}}" {...legend} slotProps={inputProps} fullWidth />
      <TextField
        label="Time Column"
        placeholder="time"
        {...timeColumn}
        helperText="SQL only: column holding the time (default: auto-detect)"
        slotProps={inputProps}
        fullWidth
      />
      <TextField
        label="Value Columns"
        placeholder="e.g. usage, idle"
        {...valueColumns}
        helperText="InfluxQL and SQL: comma separated columns becoming series (default: every column which is not a label)"
        slotProps={inputProps}
        fullWidth
      />
      <TextField
        label="Label Columns"
        placeholder="e.g. host, region"
        {...labelColumns}
        helperText="InfluxQL and SQL: comma separated columns splitting the series (default: the text columns)"
        slotProps={inputProps}
        fullWidth
      />
      <TextField
        type="number"
        label="Min Step (seconds)"
        placeholder="10"
        {...minStep}
        helperText="Lower bound of $__interval, e.g. the collection interval of the data"
        slotProps={inputProps}
        fullWidth
      />
    </Stack>
  );
}
