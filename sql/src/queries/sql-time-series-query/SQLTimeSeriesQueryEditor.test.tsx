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
// Always mock e-charts during test because of no valid jsdom

import type * as PluginSystemModule from '@perses-dev/plugin-system';
import type { DatasourceSelectProps } from '@perses-dev/plugin-system';
import { fireEvent, render, screen } from '@testing-library/react';

import { SQLTimeSeriesQueryEditor } from './SQLTimeSeriesQueryEditor';

let selectDatasource: DatasourceSelectProps['onChange'];

vi.mock('@perses-dev/plugin-system', async (importOriginal) => ({
  ...(await importOriginal<typeof PluginSystemModule>()),
  DatasourceSelect: (props: DatasourceSelectProps): null => {
    selectDatasource = props.onChange;
    return null;
  },
}));

describe('SQLTimeSeriesQueryEditor', () => {
  it('keeps a variable datasource as selected', () => {
    const onChange = vi.fn();
    render(<SQLTimeSeriesQueryEditor value={{ query: '' }} onChange={onChange} />);

    selectDatasource('$datasource');

    expect(onChange).toHaveBeenCalledWith({ query: '', datasource: '$datasource' });
  });

  it('sets the format of the time column', () => {
    const onChange = vi.fn();
    render(<SQLTimeSeriesQueryEditor value={{ query: '' }} onChange={onChange} />);

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Time Format' }));
    fireEvent.click(screen.getByRole('option', { name: 'Unix (seconds)' }));

    expect(onChange).toHaveBeenCalledWith({ query: '', timeFormat: 'unix' });
  });
});
