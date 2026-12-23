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

import { expect, test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';

import { DATABASES, PROJECT, databaseHost, queryProxy, waitForDatasources } from './helpers';

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

/** Creates a datasource which connects with TLS and the certificates of a secret. */
async function createTlsDatasource(
  request: APIRequestContext,
  name: string,
  database: (typeof DATABASES)[number],
  secret: string,
): Promise<void> {
  const url = `/api/v1/projects/${PROJECT}/datasources`;
  const { driver, datasource } = database;
  const spec = {
    driver,
    host: await databaseHost(request, datasource),
    database: 'perses_test',
    secret,
    ...(driver === 'postgres' && { postgres: { sslMode: 'verify-full' } }),
  };
  await request.delete(`${url}/${name}`);
  const response = await request.post(url, {
    data: {
      kind: 'Datasource',
      metadata: { name, project: PROJECT },
      spec: { default: false, plugin: { kind: 'SQLDatasource', spec: { proxy: { kind: 'SQLProxy', spec } } } },
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

// The user of the connection, and whether the connection is encrypted
const SESSION = {
  postgres: 'SELECT current_user AS name, ssl::text AS encrypted FROM pg_stat_ssl WHERE pid = pg_backend_pid()',
  mysql:
    "SELECT SUBSTRING_INDEX(CURRENT_USER(), '@', 1) AS name, IF(VARIABLE_VALUE <> '', 'true', 'false') AS encrypted " +
    "FROM performance_schema.session_status WHERE VARIABLE_NAME = 'Ssl_cipher'",
  mariadb:
    "SELECT SUBSTRING_INDEX(CURRENT_USER(), '@', 1) AS name, IF(VARIABLE_VALUE <> '', 'true', 'false') AS encrypted " +
    "FROM information_schema.session_status WHERE VARIABLE_NAME = 'SSL_CIPHER'",
};

const CASES = [
  { title: 'verifies the server with the CA of the secret', secret: 'sql-tls-ca', user: 'perses' },
  { title: 'presents the client certificate of the secret', secret: 'sql-tls-client', user: 'perses_x509' },
  { title: 'fails where a client certificate is required', secret: 'sql-tls-no-client', user: undefined },
  { title: 'rejects a server which the CA of the secret did not sign', secret: 'sql-tls-other-ca', user: undefined },
];

test.describe('TLS with the certificates of a secret', () => {
  for (const database of DATABASES) {
    for (const { title, secret, user } of CASES) {
      test(`${title} on ${database.label}`, async ({ request }, testInfo) => {
        const name = `tls-${testInfo.testId}`;
        await createTlsDatasource(request, name, database, secret);

        const { status, rows } = await queryProxy(request, name, SESSION[database.driver]);

        expect({ connected: status === 200, rows }).toEqual(
          user ? { connected: true, rows: [{ name: user, encrypted: 'true' }] } : { connected: false, rows: [] },
        );
      });
    }
  }
});
