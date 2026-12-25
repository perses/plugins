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

import type { DatasourceClient } from '@perses-dev/plugin-system';
import type { HTTPProxy } from '@perses-dev/spec';

export type InfluxDBVersion = 'v1' | 'v3';

export interface InfluxDBSpec {
  version: InfluxDBVersion;
  directUrl?: string;
  proxy?: HTTPProxy;
  /** v1: the database to query. */
  database?: string;
  /** v3: the organization, only needed by Flux. */
  organization?: string;
  /** v3: the database (bucket) to query. */
  bucket?: string;
}

export interface InfluxDBV1Series {
  name: string;
  columns: string[];
  values?: Array<Array<string | number | boolean | null>>;
  tags?: Record<string, string>;
  /** Set by InfluxDB 1.x when it returned only the first rows, see its `max-row-limit`. */
  partial?: boolean;
}

export interface InfluxDBV1Response {
  results: Array<{
    series?: InfluxDBV1Series[];
    error?: string;
  }>;
}

export type InfluxDBSQLRow = Record<string, string | number | boolean | null>;

export interface InfluxDBClient extends DatasourceClient {
  options: { datasourceUrl: string };
  version: InfluxDBVersion;
  /** InfluxQL, available for v1 and v3. Timestamps are returned in milliseconds. */
  queryInfluxQL(query: string, signal?: AbortSignal): Promise<InfluxDBV1Response>;
  /** SQL, only available for v3. */
  querySQL(query: string, signal?: AbortSignal): Promise<InfluxDBSQLRow[]>;
  /** Flux, only available for v3 datasources whose server has the `/api/v2/query` API. Returns CSV. */
  queryFlux(query: string, signal?: AbortSignal): Promise<string>;
}
