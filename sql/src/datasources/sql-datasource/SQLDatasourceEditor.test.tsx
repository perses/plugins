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

import { fireEvent, render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import type { SQLProxySpec } from './sql-datasource-types';
import { SQLDatasourceEditor } from './SQLDatasourceEditor';

function renderEditor(spec: SQLProxySpec): Mock {
  const onChange = vi.fn();
  render(<SQLDatasourceEditor value={{ proxy: { kind: 'SQLProxy', spec } }} onChange={onChange} />);
  return onChange;
}

const base = { host: 'localhost:3306', database: 'db' };

describe('SQLDatasourceEditor', () => {
  it('stores MariaDB options under the mariadb key', () => {
    const onChange = renderEditor({ ...base, driver: 'mariadb' });

    fireEvent.change(screen.getByLabelText('Read Timeout (optional)'), { target: { value: '5s' } });

    expect(onChange.mock.calls[0]?.[0].proxy.spec).toEqual({
      ...base,
      driver: 'mariadb',
      mariadb: { readTimeout: '5s' },
    });
  });

  it('drops the options of the previous driver when the driver changes', () => {
    const onChange = renderEditor({ ...base, driver: 'postgres', postgres: { sslMode: 'require' } });

    fireEvent.mouseDown(screen.getAllByRole('combobox')[0] as HTMLElement);
    fireEvent.click(screen.getByRole('option', { name: 'MySQL' }));

    expect(onChange.mock.calls[0]?.[0].proxy.spec).toStrictEqual({ ...base, driver: 'mysql' });
  });

  it.each([
    ['mysql', 'Disabled', 'false'],
    ['mariadb', 'Skip certificate verification', 'skip-verify'],
  ] as const)('stores the TLS choice of %s as the tls parameter', (driver, option, tls) => {
    const onChange = renderEditor({ ...base, driver, [driver]: { params: { charset: 'utf8mb4' } } });

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'TLS' }));
    fireEvent.click(screen.getByRole('option', { name: option }));

    expect(onChange.mock.calls[0]?.[0].proxy.spec[driver]).toEqual({ params: { charset: 'utf8mb4', tls } });
  });

  it('removes the tls parameter to verify the certificate, which is the default of the proxy', () => {
    const onChange = renderEditor({ ...base, driver: 'mysql', mysql: { params: { tls: 'false' } } });

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'TLS' }));
    fireEvent.click(screen.getByRole('option', { name: 'Verify certificate (default)' }));

    expect(onChange.mock.calls[0]?.[0].proxy.spec.mysql.params).toBeUndefined();
  });

  it('shows a tls parameter it offers no choice for', () => {
    renderEditor({ ...base, driver: 'mysql', mysql: { params: { tls: 'true' } } });

    expect(screen.getByRole('combobox', { name: 'TLS' }).textContent).toBe('true');
  });

  it('shows the SSL mode the proxy uses when none is set', () => {
    renderEditor({ ...base, driver: 'postgres' });

    expect(screen.getAllByRole('combobox')[1]?.textContent).toBe('Default (prefer)');
  });

  it('removes the sslMode when the default is chosen', () => {
    const onChange = renderEditor({ ...base, driver: 'postgres', postgres: { sslMode: 'require' } });

    fireEvent.mouseDown(screen.getAllByRole('combobox')[1] as HTMLElement);
    fireEvent.click(screen.getByRole('option', { name: 'Default (prefer)' }));

    expect(onChange.mock.calls[0]?.[0].proxy.spec.postgres).toEqual({});
  });

  it('names the driver selection', () => {
    renderEditor({ ...base, driver: 'postgres' });

    expect(screen.getByRole('combobox', { name: 'Database Driver' })).toBeTruthy();
  });

  it.each(['postgres', 'mysql'] as const)('cannot be changed in read-only mode (%s)', (driver) => {
    render(
      <SQLDatasourceEditor
        value={{ proxy: { kind: 'SQLProxy', spec: { ...base, driver } } }}
        onChange={vi.fn()}
        isReadonly
      />,
    );

    const inputs = [...screen.getAllByRole('textbox'), ...screen.queryAllByRole('spinbutton')];
    expect(inputs.filter((input) => !input.hasAttribute('readonly'))).toEqual([]);
    for (const select of screen.getAllByRole('combobox')) {
      fireEvent.mouseDown(select);
    }
    expect(screen.queryByRole('option')).toBeNull();
  });
});
