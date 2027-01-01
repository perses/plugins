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

import { undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import type * as PluginSystemModule from '@perses-dev/plugin-system';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';

import type { PrometheusDatasourceSelector } from '../model';
import { PromQLEditor } from './PromQLEditor';

const mocks = vi.hoisted(() => ({ formatQuery: vi.fn() }));

vi.mock('@perses-dev/plugin-system', async (importOriginal) => {
  const variables = { job: { value: 'api', loading: false } };
  return {
    ...(await importOriginal<typeof PluginSystemModule>()),
    useReplaceVariablesInString: (value?: string): string | undefined => value,
    useAllVariableValues: (): object => variables,
    useVariableValues: (): object => variables,
    useDatasourceStore: (): object => ({}),
    useDatasourceClient: (): object => ({ data: { formatQuery: mocks.formatQuery } }),
  };
});

// In the tests, this package loads its own copy of @codemirror/state, which the editor rejects
vi.mock('@prometheus-io/codemirror-promql', () => ({
  PromQLExtension: class {
    activateLinter = (): this => this;
    setComplete = (): this => this;
    asExtension = (): [] => [];
  },
}));

vi.mock('../plugins/interpolation', () => ({
  getInterpolatedRequestOptions: async (): Promise<object> => ({}),
}));

const datasource: PrometheusDatasourceSelector = { kind: 'PrometheusDatasource' };
const QUERY = 'sum by(job)(rate(foo{job="$job"}[$__rate_interval]))';
const FORMATTED = 'sum by (job) (rate(foo{job="$job"}[$__rate_interval]))';

function renderEditor(props: Partial<ComponentProps<typeof PromQLEditor>> = {}): EditorView {
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <PromQLEditor completeConfig={{}} datasource={datasource} value={QUERY} {...props} />
    </QueryClientProvider>,
  );
  return EditorView.findFromDOM(container)!;
}

const clickFormat = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'Format expression' }));
};

describe('PromQLEditor format', () => {
  beforeEach(() => {
    mocks.formatQuery.mockReset();
    mocks.formatQuery.mockImplementation(async ({ query }: { query: string }) => ({
      status: 'success',
      data: query.replace('by(job)(', 'by (job) ('),
    }));
  });

  it('formats the query and keeps its variables', async () => {
    const onChange = vi.fn();
    const view = renderEditor({ onChange });
    clickFormat();

    await waitFor(() => expect(view.state.doc.toString()).toBe(FORMATTED));
    expect(mocks.formatQuery).toHaveBeenCalledWith({ query: 'sum by(job)(rate(foo{job="var100"}[101ms]))' }, {});
    expect(onChange).toHaveBeenLastCalledWith(FORMATTED, expect.anything());
  });

  it('focuses the editor, so that the parents saving on blur get the formatted query', async () => {
    const view = renderEditor();
    clickFormat();
    await waitFor(() => expect(view.contentDOM).toHaveFocus());
  });

  it('can be undone', async () => {
    const view = renderEditor();
    clickFormat();
    await waitFor(() => expect(view.state.doc.toString()).toBe(FORMATTED));

    act(() => void undo(view));
    expect(view.state.doc.toString()).toBe(QUERY);
  });

  it('shows the error and keeps the query, until it is edited', async () => {
    mocks.formatQuery.mockRejectedValue(new Error('unclosed left parenthesis'));
    const view = renderEditor();
    clickFormat();

    expect(await screen.findByText(/unclosed left parenthesis/)).toBeInTheDocument();
    expect(view.state.doc.toString()).toBe(QUERY);

    act(() => view.dispatch({ changes: { from: 0, insert: ' ' } }));
    await waitFor(() => expect(screen.queryByText(/unclosed left parenthesis/)).not.toBeInTheDocument());
  });

  it('does not overwrite what is typed while the query is being formatted', async () => {
    const response = { resolve: (_: object): void => {} };
    mocks.formatQuery.mockReturnValue(new Promise((resolve) => (response.resolve = resolve)));
    const view = renderEditor();
    clickFormat();
    await waitFor(() => expect(mocks.formatQuery).toHaveBeenCalled());

    act(() => view.dispatch({ changes: { from: 0, insert: '1 + ' } }));
    await act(async () =>
      response.resolve({ status: 'success', data: 'sum by (job) (rate(foo{job="var100"}[101ms]))' }),
    );
    expect(view.state.doc.toString()).toBe(`1 + ${QUERY}`);
  });

  it('does not format a query with comments, as they would be lost', async () => {
    renderEditor({ value: 'up # is it up?' });
    clickFormat();

    expect(await screen.findByText(/would remove the comments/)).toBeInTheDocument();
    expect(mocks.formatQuery).not.toHaveBeenCalled();
  });

  it('is not available when the editor is read-only', () => {
    renderEditor({ isReadOnly: true });
    expect(screen.queryByRole('button', { name: 'Format expression' })).not.toBeInTheDocument();
  });
});
