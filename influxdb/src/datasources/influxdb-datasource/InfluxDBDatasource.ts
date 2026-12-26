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

import { fetch as persesFetch } from '@perses-dev/client';
import type { DatasourcePlugin } from '@perses-dev/plugin-system';

import { assertReadOnlyInfluxQL } from '../../model/read-only-influxql';
import type { InfluxDBClient, InfluxDBSpec, InfluxDBSQLRow, InfluxDBV1Response } from './influxdb-datasource-types';
import { InfluxDBDatasourceEditor } from './InfluxDBDatasourceEditor';

function postJson(body: unknown, signal?: AbortSignal): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal };
}

const createClient: DatasourcePlugin<InfluxDBSpec, InfluxDBClient>['createClient'] = (spec, options) => {
  const datasourceUrl = spec.directUrl || options.proxyUrl;
  if (!datasourceUrl) {
    throw new Error('No URL specified for InfluxDBDatasource client. Configure directUrl or a proxy.');
  }
  // The proxy URL is relative, so URLs are built by concatenation rather than with `new URL()`.
  const baseUrl = datasourceUrl.replace(/\/+$/, '');
  const fetch = options.fetch ?? persesFetch;

  const request = async (path: string, init: RequestInit): Promise<Response> => {
    const response = await fetch(`${baseUrl}${path}`, init);
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`InfluxDB query failed: ${body || response.statusText}`);
    }
    return response;
  };

  const requireVersion = (version: InfluxDBSpec['version'], language: string): void => {
    if (spec.version !== version) {
      throw new Error(`${language} queries need an InfluxDB ${version} datasource, this one is ${spec.version}`);
    }
  };

  return {
    options: { datasourceUrl },
    version: spec.version,
    queryInfluxQL: async (query, signal): Promise<InfluxDBV1Response> => {
      await assertReadOnlyInfluxQL(query);
      // InfluxDB 3 serves the same API as 1.x, where the bucket is the database
      const database = spec.version === 'v1' ? spec.database : spec.bucket;
      if (!database) {
        throw new Error(spec.version === 'v1' ? 'Database is required for InfluxDB v1' : 'Bucket is required');
      }
      const params = new URLSearchParams({ db: database, q: query, epoch: 'ms' });
      // GET does not make this read-only: InfluxDB 1.x still runs writes, hence the check above.
      const response = await request(`/query?${params.toString()}`, { method: 'GET', signal });
      return response.json() as Promise<InfluxDBV1Response>;
    },
    querySQL: async (query, signal): Promise<InfluxDBSQLRow[]> => {
      requireVersion('v3', 'SQL');
      if (!spec.bucket) {
        throw new Error('Bucket (database) is required for InfluxDB v3');
      }
      const response = await request(
        '/api/v3/query_sql',
        postJson({ db: spec.bucket, q: query, format: 'json' }, signal),
      );
      return response.json() as Promise<InfluxDBSQLRow[]>;
    },
    queryFlux: async (query, signal): Promise<string> => {
      requireVersion('v3', 'Flux');
      if (!spec.organization) {
        throw new Error('Organization is required for Flux queries');
      }
      const params = new URLSearchParams({ org: spec.organization });
      const response = await request(`/api/v2/query?${params.toString()}`, postJson({ query, type: 'flux' }, signal));
      return response.text();
    },
  };
};

export const InfluxDBDatasource: DatasourcePlugin<InfluxDBSpec, InfluxDBClient> = {
  createClient,
  createInitialOptions: () => ({ version: 'v1', database: '' }),
  OptionsEditorComponent: InfluxDBDatasourceEditor,
};
