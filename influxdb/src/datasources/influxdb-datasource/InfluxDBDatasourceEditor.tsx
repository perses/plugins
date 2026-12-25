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
import type { OptionsEditorProps } from '@perses-dev/plugin-system';
import { HTTPSettingsEditor } from '@perses-dev/plugin-system';
import type { HTTPDatasourceSpec, HTTPProxy } from '@perses-dev/spec';
import type { ReactElement } from 'react';

import type { InfluxDBSpec, InfluxDBVersion } from './influxdb-datasource-types';

const ALLOWED_ENDPOINTS = {
  v1: [{ endpointPattern: '/query', method: 'GET' as const }],
  v3: [
    { endpointPattern: '/query', method: 'GET' as const },
    { endpointPattern: '/api/v3/query_sql', method: 'POST' as const },
    { endpointPattern: '/api/v2/query', method: 'POST' as const },
  ],
};

function hasDefaultEndpoints(proxy: HTTPProxy, version: InfluxDBVersion): boolean {
  return JSON.stringify(proxy.spec.allowedEndpoints) === JSON.stringify(ALLOWED_ENDPOINTS[version]);
}

/** Replace the endpoints of a proxy if they are still the defaults of the other version. */
function withEndpointsOf(proxy: HTTPProxy, version: InfluxDBVersion): HTTPProxy {
  if (!hasDefaultEndpoints(proxy, version === 'v1' ? 'v3' : 'v1')) return proxy;
  return { ...proxy, spec: { ...proxy.spec, allowedEndpoints: ALLOWED_ENDPOINTS[version] } };
}

/** Settings of an InfluxDB datasource: its version, its database or bucket and how to connect to it. */
export function InfluxDBDatasourceEditor({
  value,
  onChange,
  isReadonly,
}: OptionsEditorProps<InfluxDBSpec>): ReactElement {
  const version = value.version ?? 'v1';

  const initialSpecProxy: HTTPDatasourceSpec = {
    proxy: { kind: 'HTTPProxy', spec: { allowedEndpoints: ALLOWED_ENDPOINTS[version], url: '' } },
  };
  const initialSpecDirect: HTTPDatasourceSpec = { directUrl: '' };

  const handleHTTPSettingsChange = (next: HTTPDatasourceSpec): void => {
    // Take the connection settings from `next` only, so that switching between proxy and direct access
    // does not leave the previous one behind.
    const { directUrl: _directUrl, proxy: _proxy, ...influxSettings } = value;
    // The settings editor keeps the defaults it was first given, which may be those of the other version.
    const connection = next.proxy ? { proxy: withEndpointsOf(next.proxy, version) } : { directUrl: next.directUrl };
    onChange({ ...influxSettings, ...connection });
  };

  const handleVersionChange = (nextVersion: InfluxDBVersion): void => {
    // The schema rejects the settings of the other version.
    const { database, bucket, organization, proxy, ...common } = value;
    onChange({
      ...common,
      version: nextVersion,
      ...(nextVersion === 'v1' ? { database: database ?? bucket ?? '' } : { bucket: bucket ?? database, organization }),
      ...(proxy ? { proxy: withEndpointsOf(proxy, nextVersion) } : {}),
    });
  };

  const field = (key: 'database' | 'organization' | 'bucket', label: string, helperText: string): ReactElement => (
    <TextField
      label={label}
      value={value[key] ?? ''}
      onChange={(e) => onChange({ ...value, [key]: e.target.value || undefined })}
      helperText={helperText}
      slotProps={{ input: { readOnly: isReadonly } }}
      fullWidth
    />
  );

  return (
    <Stack gap={2} sx={{ width: '100%' }}>
      <TextField
        select
        label="Version"
        value={version}
        onChange={(e) => handleVersionChange(e.target.value as InfluxDBVersion)}
        slotProps={{ input: { readOnly: isReadonly } }}
        fullWidth
      >
        <MenuItem value="v1">InfluxDB v1</MenuItem>
        <MenuItem value="v3">InfluxDB v3</MenuItem>
      </TextField>

      {version === 'v1' && field('database', 'Database', 'Database to query')}
      {version === 'v3' && field('bucket', 'Bucket', 'Database (bucket) to query')}
      {version === 'v3' && field('organization', 'Organization', 'Only needed for Flux queries')}

      <HTTPSettingsEditor
        value={value}
        onChange={handleHTTPSettingsChange}
        isReadonly={isReadonly}
        initialSpecDirect={initialSpecDirect}
        initialSpecProxy={initialSpecProxy}
      />
    </Stack>
  );
}
