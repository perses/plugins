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

import { Stack, TextField, MenuItem } from '@mui/material';
import type { OptionsEditorProps } from '@perses-dev/plugin-system';
import type { ReactElement } from 'react';

import type { SQLDatasourceSpec, SQLProxySpec, SQLDriver, SSLMode } from './sql-datasource-types';

const SQL_DRIVERS: Array<{ value: SQLDriver; label: string }> = [
  { value: 'postgres', label: 'PostgreSQL' },
  { value: 'mysql', label: 'MySQL' },
  { value: 'mariadb', label: 'MariaDB' },
];

// Without an sslMode, the PostgreSQL driver of the proxy prefers TLS.
const SSL_MODES: Array<{ value: SSLMode | ''; label: string }> = [
  { value: '', label: 'Default (prefer)' },
  { value: 'disable', label: 'Disable' },
  { value: 'allow', label: 'Allow' },
  { value: 'prefer', label: 'Prefer' },
  { value: 'require', label: 'Require' },
  { value: 'verify-ca', label: 'Verify CA' },
  { value: 'verify-full', label: 'Verify Full' },
];

// Values of the `tls` parameter of the MySQL driver. Without it, the proxy verifies the certificate of the server.
const TLS_MODES = [
  { value: '', label: 'Verify certificate (default)' },
  { value: 'skip-verify', label: 'Skip certificate verification' },
  { value: 'preferred', label: 'Use TLS if the server offers it' },
  { value: 'false', label: 'Disabled' },
];

export function SQLDatasourceEditor(props: OptionsEditorProps<SQLDatasourceSpec>): ReactElement {
  const { value, onChange, isReadonly } = props;

  const inputProps = { input: { readOnly: isReadonly } };
  const selectProps = { select: { displayEmpty: true }, inputLabel: { shrink: true }, ...inputProps };

  // Access the actual config through proxy.spec
  const config = value?.proxy?.spec || ({} as SQLProxySpec);

  const driver = config.driver || 'postgres';
  // MySQL and MariaDB share their options, but each driver stores them under its own key.
  const mysqlConfig = driver === 'mariadb' ? config.mariadb : config.mysql;
  // A tls parameter written by hand, such as `true`, is listed too, so that the field does not look unset
  const tlsParam = mysqlConfig?.params?.tls ?? '';
  const tlsModes = TLS_MODES.some((mode) => mode.value === tlsParam)
    ? TLS_MODES
    : [...TLS_MODES, { value: tlsParam, label: tlsParam }];

  const handleChange = (field: keyof SQLProxySpec, fieldValue: unknown): void => {
    onChange({
      proxy: {
        kind: 'SQLProxy',
        spec: {
          ...config,
          [field]: fieldValue,
        },
      },
    });
  };

  const handleDriverChange = (newDriver: SQLDriver): void => {
    // The backend rejects a spec that holds the options of another driver.
    const { mysql: _mysql, mariadb: _mariadb, postgres: _postgres, ...common } = config;
    onChange({
      proxy: {
        kind: 'SQLProxy',
        spec: { ...common, driver: newDriver },
      },
    });
  };

  const handleNestedChange = (parent: SQLDriver, field: string, fieldValue: unknown): void => {
    onChange({
      proxy: {
        kind: 'SQLProxy',
        spec: {
          ...config,
          [parent]: {
            ...config[parent],
            [field]: fieldValue,
          },
        },
      },
    });
  };

  const handleTLSChange = (tls: string): void => {
    const { tls: _tls, ...otherParams } = mysqlConfig?.params ?? {};
    const params = tls ? { ...otherParams, tls } : otherParams;
    handleNestedChange(driver, 'params', Object.keys(params).length > 0 ? params : undefined);
  };

  return (
    <Stack spacing={2}>
      <TextField
        select
        fullWidth
        label="Database Driver"
        value={driver}
        onChange={(e) => handleDriverChange(e.target.value as SQLDriver)}
        slotProps={inputProps}
      >
        {SQL_DRIVERS.map((d) => (
          <MenuItem key={d.value} value={d.value}>
            {d.label}
          </MenuItem>
        ))}
      </TextField>

      <TextField
        fullWidth
        label="Host"
        placeholder="localhost:5432"
        value={config.host || ''}
        onChange={(e) => handleChange('host', e.target.value)}
        helperText="Format: hostname:port"
        required
        slotProps={inputProps}
      />

      <TextField
        fullWidth
        label="Database"
        placeholder="mydb"
        value={config.database || ''}
        onChange={(e) => handleChange('database', e.target.value)}
        helperText="Database name"
        required
        slotProps={inputProps}
      />

      <TextField
        fullWidth
        label="Secret (optional)"
        placeholder="my-db-secret"
        value={config.secret || ''}
        onChange={(e) => handleChange('secret', e.target.value)}
        helperText="Secret containing credentials and TLS certificates"
        slotProps={inputProps}
      />

      {driver === 'postgres' && (
        <>
          <TextField
            select
            fullWidth
            label="SSL Mode"
            value={config.postgres?.sslMode ?? ''}
            onChange={(e) => handleNestedChange('postgres', 'sslMode', e.target.value || undefined)}
            helperText="A secret with a TLS config requires Require, Verify CA or Verify Full"
            slotProps={selectProps}
          >
            {SSL_MODES.map((mode) => (
              <MenuItem key={mode.value} value={mode.value}>
                {mode.label}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            type="number"
            fullWidth
            label="Max Connections (optional)"
            placeholder="25"
            value={config.postgres?.maxConns || ''}
            onChange={(e) => handleNestedChange('postgres', 'maxConns', parseInt(e.target.value) || undefined)}
            helperText="Maximum number of connections in the pool"
            slotProps={inputProps}
          />

          <TextField
            fullWidth
            label="Connect Timeout (optional)"
            placeholder="30s"
            value={config.postgres?.connectTimeout || ''}
            onChange={(e) => handleNestedChange('postgres', 'connectTimeout', e.target.value)}
            helperText="Connection timeout (e.g., 30s, 1m)"
            slotProps={inputProps}
          />
        </>
      )}

      {(driver === 'mysql' || driver === 'mariadb') && (
        <>
          <TextField
            select
            fullWidth
            label="TLS"
            value={tlsParam}
            onChange={(e) => handleTLSChange(e.target.value)}
            helperText="Ignored when the secret defines a TLS config"
            slotProps={selectProps}
          >
            {tlsModes.map((mode) => (
              <MenuItem key={mode.value} value={mode.value}>
                {mode.label}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            fullWidth
            label="Timeout (optional)"
            placeholder="30s"
            value={mysqlConfig?.timeout || ''}
            onChange={(e) => handleNestedChange(driver, 'timeout', e.target.value)}
            helperText="Connection timeout (e.g., 30s, 1m)"
            slotProps={inputProps}
          />

          <TextField
            fullWidth
            label="Read Timeout (optional)"
            placeholder="30s"
            value={mysqlConfig?.readTimeout || ''}
            onChange={(e) => handleNestedChange(driver, 'readTimeout', e.target.value)}
            helperText="I/O read timeout"
            slotProps={inputProps}
          />

          <TextField
            fullWidth
            label="Write Timeout (optional)"
            placeholder="30s"
            value={mysqlConfig?.writeTimeout || ''}
            onChange={(e) => handleNestedChange(driver, 'writeTimeout', e.target.value)}
            helperText="I/O write timeout"
            slotProps={inputProps}
          />
        </>
      )}
    </Stack>
  );
}
