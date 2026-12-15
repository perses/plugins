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

import type * as PluginSystemModule from '@perses-dev/plugin-system';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';

import type { PrometheusDatasourceSelector } from '../model';
import { PromQLEditor } from './PromQLEditor';

const mocks = vi.hoisted(() => ({
  useParseQuery: vi.fn(),
}));

vi.mock('@perses-dev/plugin-system', async (importOriginal) => ({
  ...(await importOriginal<typeof PluginSystemModule>()),
  useReplaceVariablesInString: (value?: string): string | undefined => value?.replace('$job', 'api'),
}));

vi.mock('./query', () => ({
  useParseQuery: mocks.useParseQuery,
}));

// CodeMirror is not under test here
vi.mock('@uiw/react-codemirror', () => ({
  default: ({ value }: { value?: string }): ReactElement => <textarea readOnly value={value} />,
}));

const datasource: PrometheusDatasourceSelector = { kind: 'PrometheusDatasource' };

describe('PromQLEditor interpolated query', () => {
  beforeEach(() => {
    mocks.useParseQuery.mockReset();
    mocks.useParseQuery.mockReturnValue({ data: undefined, isPending: false, error: null });
  });

  it('shows the query with dashboard and built-in variables replaced', () => {
    render(
      <PromQLEditor
        completeConfig={{}}
        datasource={datasource}
        value='rate(http_requests_total{job="$job"}[$__rate_interval])'
        treeViewMetadata={{ minStepMs: 15000, intervalMs: 60000 }}
      />,
    );
    expect(screen.queryByTestId('interpolated-query')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show interpolated query' }));

    expect(screen.getByTestId('interpolated-query')).toHaveTextContent('rate(http_requests_total{job="api"}[1m15s])');
    expect(mocks.useParseQuery).toHaveBeenLastCalledWith(
      'rate(http_requests_total{job="api"}[1m15s])',
      datasource,
      true,
    );
  });

  it('does not parse the query until the interpolated query or tree view is opened', () => {
    render(<PromQLEditor completeConfig={{}} datasource={datasource} value="up" />);
    expect(mocks.useParseQuery).toHaveBeenLastCalledWith('up', datasource, false);
  });

  it('hides the interpolated query with the close button', () => {
    render(<PromQLEditor completeConfig={{}} datasource={datasource} value="up" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show interpolated query' }));

    const closeButtons = screen.getAllByRole('button', { name: 'Hide interpolated query' });
    fireEvent.click(closeButtons[closeButtons.length - 1]!);

    expect(screen.queryByTestId('interpolated-query')).not.toBeInTheDocument();
  });
});
