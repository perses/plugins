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

import { Alert, Button, IconButton, Stack, TextField, Typography } from '@mui/material';
import type { DatasourceEditorProps } from '@perses-dev/plugin-system';
import { HTTPSettingsEditor } from '@perses-dev/plugin-system';
import CloseIcon from 'mdi-material-ui/Close';
import PlusIcon from 'mdi-material-ui/Plus';
import type { ReactElement } from 'react';

import type { ClickHouseLogsSettings } from '../../model/telemetry';
import { DEFAULT_TELEMETRY } from '../../model/telemetry';
import { useRowKeys } from '../../query-builder/use-row-keys';
import { allowsConnectionTest, HEALTH_CHECK_PATH } from './allowed-endpoints';
import type { ClickHouseDatasourceSpec } from './click-house-datasource-types';

export type ClickHouseDatasourceEditorProps = DatasourceEditorProps<ClickHouseDatasourceSpec>;

const initialSpecDirect: ClickHouseDatasourceSpec = {
  directUrl: '',
};

const initialSpecProxy: ClickHouseDatasourceSpec = {
  proxy: {
    kind: 'HTTPProxy',
    spec: {
      allowedEndpoints: [
        // Queries. The plugin sends them with `readonly=2`, but only the grants of the ClickHouse user are a guarantee:
        // connect with a read-only user.
        {
          endpointPattern: '^/$',
          method: 'POST',
        },
        // Connection test
        {
          endpointPattern: '^/ping$',
          method: 'GET',
        },
      ],
      url: '',
    },
  },
};

type SettingValue = string | number | boolean;

/** parseSettingValue reads the value of a setting as typed: a number, a boolean, or else a text. */
export function parseSettingValue(text: string): SettingValue {
  const trimmed = text.trim();
  if (trimmed === 'true' || trimmed === 'false') return trimmed === 'true';
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return text;
}

const LOG_COLUMNS: Array<{ key: Exclude<keyof ClickHouseLogsSettings, 'table'>; label: string }> = [
  { key: 'timeColumn', label: 'Time column' },
  { key: 'bodyColumn', label: 'Body column' },
  { key: 'serviceColumn', label: 'Service column' },
  { key: 'traceIdColumn', label: 'Trace ID column' },
];

interface SectionProps {
  value: ClickHouseDatasourceSpec;
  onChange: (next: ClickHouseDatasourceSpec) => void;
  isReadonly?: boolean;
}

// Removes the empty settings of a section, and the section once it is empty.
function withSection<Key extends 'logs' | 'traces'>(
  spec: ClickHouseDatasourceSpec,
  key: Key,
  section: NonNullable<ClickHouseDatasourceSpec[Key]>,
): ClickHouseDatasourceSpec {
  const kept = Object.fromEntries(
    Object.entries(section).filter(([, setting]) => setting !== undefined && setting !== ''),
  );
  const { [key]: _previous, ...rest } = spec;
  return Object.keys(kept).length === 0 ? rest : { ...rest, [key]: kept };
}

/** TelemetrySettings tells where the logs and the traces are, the OpenTelemetry tables by default. */
function TelemetrySettings({ value, onChange, isReadonly }: SectionProps): ReactElement {
  const logs = value.logs ?? {};
  const field = (
    label: string,
    current: string | undefined,
    placeholder: string,
    update: (next: string) => void,
  ): ReactElement => (
    <TextField
      size="small"
      fullWidth
      label={label}
      value={current ?? ''}
      placeholder={placeholder}
      slotProps={{ input: { readOnly: isReadonly }, inputLabel: { shrink: true } }}
      onChange={(event) => update(event.target.value)}
    />
  );
  return (
    <Stack spacing={2} sx={{ mb: 2 }}>
      <Typography variant="h4">Logs and traces</Typography>
      <Typography variant="body2" color="text.secondary">
        Where the explorer finds the logs and the traces, e.g. to show the logs around a log or the logs of a trace.
        Leave a field empty for the table and the columns of the ClickHouse exporter of the OpenTelemetry Collector.
      </Typography>
      <Stack direction="row" spacing={2}>
        {field('Logs table', logs.table, DEFAULT_TELEMETRY.logs.table, (table) =>
          onChange(withSection(value, 'logs', { ...logs, table })),
        )}
        {field('Traces table', value.traces?.table, DEFAULT_TELEMETRY.traces.table, (table) =>
          onChange(withSection(value, 'traces', { table })),
        )}
      </Stack>
      <Stack direction="row" spacing={2}>
        {LOG_COLUMNS.map(({ key, label }) => (
          <Stack key={key} flex={1}>
            {field(label, logs[key], DEFAULT_TELEMETRY.logs[key], (column) =>
              onChange(withSection(value, 'logs', { ...logs, [key]: column })),
            )}
          </Stack>
        ))}
      </Stack>
    </Stack>
  );
}

/** QuerySettings edits the ClickHouse settings sent with every query. */
function QuerySettings({ value, onChange, isReadonly }: SectionProps): ReactElement {
  const entries = Object.entries(value.settings ?? {});
  // The rows are not keyed by the name of their setting, which changes as it is typed.
  const { keys, removeKey } = useRowKeys(entries.length);
  const update = (next: Array<[string, SettingValue]>): void => {
    const { settings: _previous, ...rest } = value;
    onChange(next.length === 0 ? rest : { ...rest, settings: Object.fromEntries(next) });
  };
  return (
    <Stack spacing={1.5} sx={{ mb: 2 }}>
      <Typography variant="h4">Query settings</Typography>
      <Typography variant="body2" color="text.secondary">
        ClickHouse settings sent with every query, e.g. max_execution_time = 30 to stop the queries running for more
        than 30 seconds. They can not replace the settings the plugin relies on, such as readonly.
      </Typography>
      {entries.map(([name, setting], index) => (
        <Stack key={keys[index]} direction="row" spacing={1} alignItems="center">
          <TextField
            size="small"
            label="Setting"
            value={name}
            slotProps={{ input: { readOnly: isReadonly } }}
            onChange={(event) =>
              update(entries.map((entry, position) => (position === index ? [event.target.value, entry[1]] : entry)))
            }
            sx={{ flex: 1 }}
          />
          <TextField
            size="small"
            label="Value"
            value={String(setting)}
            slotProps={{ input: { readOnly: isReadonly } }}
            onChange={(event) =>
              update(
                entries.map((entry, position) =>
                  position === index ? [entry[0], parseSettingValue(event.target.value)] : entry,
                ),
              )
            }
            sx={{ flex: 1 }}
          />
          {isReadonly ? null : (
            <IconButton
              aria-label={`Remove the setting ${name}`}
              size="small"
              onClick={() => {
                removeKey(index);
                update(entries.filter((_entry, position) => position !== index));
              }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          )}
        </Stack>
      ))}
      {isReadonly ? null : (
        <Button
          size="small"
          variant="outlined"
          startIcon={<PlusIcon />}
          sx={{ alignSelf: 'flex-start' }}
          // A new setting needs a name of its own: settings are keyed by name.
          onClick={() => update([...entries, [`setting_${entries.length + 1}`, '']])}
        >
          Add setting
        </Button>
      )}
    </Stack>
  );
}

export function ClickHouseDatasourceEditor(props: ClickHouseDatasourceEditorProps): ReactElement {
  const { value, onChange, isReadonly, testConnection } = props;

  return (
    <>
      <Typography variant="h4" mb={2}>
        General Settings
      </Typography>
      <TextField
        size="small"
        fullWidth
        label="Default database"
        value={value.database ?? ''}
        placeholder="default"
        slotProps={{
          input: { readOnly: isReadonly },
          // Above the field, so that the placeholder is visible.
          inputLabel: { shrink: true },
        }}
        onChange={(event) => onChange({ ...value, database: event.target.value || undefined })}
        helperText="Database of the tables that queries do not qualify, e.g. the one holding the OpenTelemetry tables. Leave it empty to use the database named default."
        sx={{ mb: 2 }}
      />
      <TelemetrySettings value={value} onChange={onChange} isReadonly={isReadonly} />
      <QuerySettings value={value} onChange={onChange} isReadonly={isReadonly} />
      <HTTPSettingsEditor
        value={value}
        onChange={onChange}
        isReadonly={isReadonly}
        testConnection={testConnection}
        initialSpecDirect={initialSpecDirect}
        initialSpecProxy={initialSpecProxy}
      />
      {value.proxy && !allowsConnectionTest(value.proxy.spec.allowedEndpoints) && (
        <Alert severity="info" sx={{ mt: 2 }}>
          The connection test calls <code>GET {HEALTH_CHECK_PATH}</code>, which the allowed endpoints of the proxy do
          not include: add the <code>^{HEALTH_CHECK_PATH}$</code> pattern with the GET method to test the connection.
        </Alert>
      )}
    </>
  );
}
