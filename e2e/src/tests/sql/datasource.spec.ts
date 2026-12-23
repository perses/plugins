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
import type { APIRequestContext, Locator, Page } from '@playwright/test';

import { DATABASES, PROJECT, SECRET, databaseHost, queryProxy, selectOption, waitForDatasources } from './helpers';

const DATASOURCES_API = `/api/v1/projects/${PROJECT}/datasources`;

test.beforeAll(async ({ request }) => {
  await waitForDatasources(request);
});

// The datasources created by a test would otherwise be offered in the query editor of the other tests
test.afterEach(async ({ request }, testInfo) => {
  await request.delete(`${DATASOURCES_API}/ds-${testInfo.testId}`);
});

async function openCreateForm(page: Page, name: string): Promise<Locator> {
  await page.goto(`/projects/${PROJECT}/datasources`);
  await page.getByRole('button', { name: 'Add Datasource' }).click();
  const drawer = page.locator('.MuiDrawer-paper');
  await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  // Depending on the installed plugins, another kind of datasource is preselected
  await selectOption(drawer, /^Source/, 'SQL Datasource');
  return drawer;
}

async function openDatasource(page: Page, name: string): Promise<Locator> {
  await page.goto(`/projects/${PROJECT}/datasources`);
  await page.getByRole('gridcell', { name, exact: true }).first().click();
  const drawer = page.locator('.MuiDrawer-paper');
  await expect(drawer.getByRole('textbox', { name: 'Host' })).toBeVisible();
  return drawer;
}

async function fillConnection(request: APIRequestContext, drawer: Locator, datasource: string): Promise<string> {
  const host = await databaseHost(request, datasource);
  await drawer.getByRole('textbox', { name: 'Host' }).fill(host);
  await drawer.getByRole('textbox', { name: 'Database' }).fill('perses_test');
  await drawer.getByRole('textbox', { name: 'Secret (optional)' }).fill(SECRET);
  return host;
}

async function save(drawer: Locator): Promise<void> {
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(drawer).toBeHidden();
}

async function savedSpec(request: APIRequestContext, name: string): Promise<unknown> {
  const response = await request.get(`${DATASOURCES_API}/${name}`);
  if (!response.ok()) {
    return undefined;
  }
  return (await response.json()).spec.plugin.spec.proxy.spec;
}

/** The TLS cipher of the connection the proxy opens, which is empty without TLS. */
async function sslCipher(request: APIRequestContext, name: string): Promise<unknown> {
  const { rows } = await queryProxy(request, name, "SHOW STATUS LIKE 'Ssl_cipher'");
  return rows[0]?.Value;
}

test.describe('SQL datasource editor', () => {
  test('creates, shows read-only and edits a PostgreSQL datasource', async ({ page, request }, testInfo) => {
    const name = `ds-${testInfo.testId}`;
    await request.delete(`${DATASOURCES_API}/${name}`);

    let drawer = await openCreateForm(page, name);
    const host = await fillConnection(request, drawer, 'sql-postgres');
    await selectOption(drawer, /^SSL Mode/, 'Disable');
    await drawer.getByRole('spinbutton', { name: 'Max Connections (optional)' }).fill('5');
    await drawer.getByRole('textbox', { name: 'Connect Timeout (optional)' }).fill('10s');
    await save(drawer);

    const created = {
      driver: 'postgres',
      host,
      database: 'perses_test',
      secret: SECRET,
      postgres: { sslMode: 'disable', maxConns: 5, connectTimeout: '10s' },
    };
    await expect.poll(() => savedSpec(request, name)).toEqual(created);
    const result = await queryProxy(request, name, 'SELECT current_database() AS db');
    expect(result.rows).toEqual([{ db: 'perses_test' }]);

    drawer = await openDatasource(page, name);
    await expect(drawer.getByRole('textbox', { name: 'Host' })).toHaveValue(host);
    await expect(drawer.getByRole('textbox', { name: 'Host' })).not.toBeEditable();
    await expect(drawer.getByRole('textbox', { name: 'Database' })).not.toBeEditable();
    await expect(drawer.getByRole('textbox', { name: 'Secret (optional)' })).not.toBeEditable();
    await expect(drawer.getByRole('combobox', { name: /^SSL Mode/ })).toHaveText('Disable');
    await expect(drawer.getByRole('spinbutton', { name: 'Max Connections (optional)' })).not.toBeEditable();
    // A read-only select does not open
    await drawer.getByRole('combobox', { name: /^SSL Mode/ }).click();
    await expect(page.getByRole('listbox')).toBeHidden();

    await drawer.getByRole('button', { name: 'Edit' }).click();
    await selectOption(drawer, /^SSL Mode/, 'Require');
    await drawer.getByRole('spinbutton', { name: 'Max Connections (optional)' }).fill('');
    await save(drawer);

    await expect
      .poll(() => savedSpec(request, name))
      .toEqual({ ...created, postgres: { sslMode: 'require', connectTimeout: '10s' } });
    await expect
      .poll(
        async () => (await queryProxy(request, name, 'SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()')).rows,
      )
      .toEqual([{ ssl: true }]);
  });

  test('offers every SSL mode of PostgreSQL', async ({ page }, testInfo) => {
    const drawer = await openCreateForm(page, `ds-${testInfo.testId}`);
    await drawer.getByRole('combobox', { name: /^SSL Mode/ }).click();
    await expect(page.getByRole('option')).toHaveText([
      'Default (prefer)',
      'Disable',
      'Allow',
      'Prefer',
      'Require',
      'Verify CA',
      'Verify Full',
    ]);
  });

  test('drops the options of the previous driver', async ({ page, request }, testInfo) => {
    const name = `ds-${testInfo.testId}`;
    await request.delete(`${DATASOURCES_API}/${name}`);

    const drawer = await openCreateForm(page, name);
    const host = await fillConnection(request, drawer, 'sql-mysql');
    await selectOption(drawer, /^SSL Mode/, 'Require');
    await selectOption(drawer, /^Database Driver/, 'MySQL');
    await expect(drawer.getByRole('combobox', { name: /^SSL Mode/ })).toBeHidden();
    await selectOption(drawer, /^TLS/, 'Disabled');
    await save(drawer);

    await expect
      .poll(() => savedSpec(request, name))
      .toEqual({
        driver: 'mysql',
        host,
        database: 'perses_test',
        secret: SECRET,
        mysql: { params: { tls: 'false' } },
      });
  });

  // The certificate of the test databases is self-signed, so verifying it, which is the default, has to fail
  const TLS_MODES = [
    { option: 'Verify certificate (default)', tls: undefined, cipher: undefined },
    { option: 'Skip certificate verification', tls: 'skip-verify', cipher: expect.stringMatching(/.+/) },
    { option: 'Use TLS if the server offers it', tls: 'preferred', cipher: expect.stringMatching(/.+/) },
    { option: 'Disabled', tls: 'false', cipher: '' },
  ];

  for (const { driver, label, datasource } of DATABASES.filter((database) => database.driver !== 'postgres')) {
    for (const { option, tls, cipher } of TLS_MODES) {
      test(`creates a ${label} datasource with TLS "${option}"`, async ({ page, request }, testInfo) => {
        const name = `ds-${testInfo.testId}`;
        await request.delete(`${DATASOURCES_API}/${name}`);

        let drawer = await openCreateForm(page, name);
        await selectOption(drawer, /^Database Driver/, label);
        const host = await fillConnection(request, drawer, datasource);
        await selectOption(drawer, /^TLS/, option);
        await drawer.getByRole('textbox', { name: 'Timeout (optional)', exact: true }).fill('10s');
        await drawer.getByRole('textbox', { name: 'Read Timeout (optional)' }).fill('20s');
        await drawer.getByRole('textbox', { name: 'Write Timeout (optional)' }).fill('30s');
        await save(drawer);

        const options = { timeout: '10s', readTimeout: '20s', writeTimeout: '30s', ...(tls && { params: { tls } }) };
        await expect
          .poll(() => savedSpec(request, name))
          .toEqual({ driver, host, database: 'perses_test', secret: SECRET, [driver]: options });
        // Without a connection there is no cipher
        await expect.poll(() => sslCipher(request, name)).toEqual(cipher);

        drawer = await openDatasource(page, name);
        await expect(drawer.getByRole('combobox', { name: /^TLS/ })).toHaveText(option);
        await expect(drawer.getByRole('textbox', { name: 'Read Timeout (optional)' })).not.toBeEditable();
      });
    }
  }
});
