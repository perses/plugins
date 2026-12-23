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

import type { PostgresConfig, SQLProxy, SQLProxySpec } from '@perses-dev/spec';

export type { MySQLConfig, PostgresConfig, SQLProxySpec } from '@perses-dev/spec';

export type SQLDriver = SQLProxySpec['driver'];

export type SSLMode = NonNullable<PostgresConfig['sslMode']>;

export interface SQLDatasourceSpec {
  proxy: SQLProxy;
}

export interface SQLDatasourceClient {
  options: {
    datasourceUrl: string;
    // Decides how the values of dashboard variables are escaped
    driver?: SQLDriver;
  };
}
