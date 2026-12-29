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
import type { ReactElement, ReactNode } from 'react';
import { FormProvider, useForm } from 'react-hook-form';

import type { InfluxDBSpec } from './influxdb-datasource-types';
import { InfluxDBDatasourceEditor } from './InfluxDBDatasourceEditor';

// The HTTP settings of the editor are bound to the form of the datasource.
function FormWrapper({ children }: { children: ReactNode }): ReactElement {
  const form = useForm();
  return <FormProvider {...form}>{children}</FormProvider>;
}

function switchVersion(value: InfluxDBSpec, to: string): InfluxDBSpec {
  const onChange = vi.fn();
  render(<InfluxDBDatasourceEditor value={value} onChange={onChange} />, { wrapper: FormWrapper });
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Version' }));
  fireEvent.click(screen.getByRole('option', { name: to }));
  return onChange.mock.calls.at(-1)?.[0];
}

const proxy = (endpointPattern: string): InfluxDBSpec['proxy'] => ({
  kind: 'HTTPProxy',
  spec: { url: 'http://influx', allowedEndpoints: [{ endpointPattern, method: 'GET' }] },
});

describe('InfluxDBDatasourceEditor', () => {
  it('moves the database and the default endpoints to the new version', () => {
    const next = switchVersion({ version: 'v1', database: 'db', proxy: proxy('/query') }, 'InfluxDB v3');
    expect(next).not.toHaveProperty('database');
    expect(next.bucket).toBe('db');
    expect(next.proxy?.spec.allowedEndpoints?.map((e) => e.endpointPattern)).toEqual([
      '/query',
      '/api/v3/query_sql',
      '/api/v2/query',
    ]);
  });

  it('keeps customized endpoints', () => {
    const next = switchVersion({ version: 'v3', bucket: 'db', proxy: proxy('/custom') }, 'InfluxDB v1');
    expect(next).toEqual({ version: 'v1', database: 'db', proxy: proxy('/custom') });
  });
});
