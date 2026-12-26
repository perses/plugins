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
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';

import type { PrometheusDatasourceSelector } from '../model';
import type ASTNode from './promql/ast';
import { binaryOperatorType, nodeType, vectorMatchCardinality } from './promql/ast';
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
  useFormatQuery: (): object => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
}));

// CodeMirror is not under test here
vi.mock('@uiw/react-codemirror', () => ({
  default: ({ value, onChange }: { value?: string; onChange?: (value: string) => void }): ReactElement => (
    <textarea aria-label="PromQL" value={value} onChange={(e) => onChange?.(e.target.value)} />
  ),
}));

const datasource: PrometheusDatasourceSelector = { kind: 'PrometheusDatasource' };

describe('PromQLEditor interpolated query', () => {
  beforeEach(() => {
    mocks.useParseQuery.mockReset();
    mocks.useParseQuery.mockReturnValue({ data: undefined, isPending: false, isLoading: false, error: null });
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

    fireEvent.click(screen.getByRole('button', { name: 'Show resolved query' }));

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

  it('shows the raw query when the parse is disabled, e.g. the datasource client is not loaded', () => {
    // a disabled query stays pending without fetching
    mocks.useParseQuery.mockReturnValue({ data: undefined, isPending: true, isLoading: false, error: null });
    render(<PromQLEditor completeConfig={{}} datasource={datasource} value="up" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show resolved query' }));

    expect(screen.getByTestId('interpolated-query')).toHaveTextContent('up');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('highlights the parsed query, keeping the vector matching modifiers', () => {
    const selector = (name: string): ASTNode => ({
      type: nodeType.vectorSelector,
      name,
      matchers: [],
      offset: 0,
      timestamp: null,
      startOrEnd: null,
    });
    const ast: ASTNode = {
      type: nodeType.binaryExpr,
      op: binaryOperatorType.mul,
      lhs: selector('foo'),
      rhs: selector('bar'),
      matching: { card: vectorMatchCardinality.manyToOne, labels: [], on: false, include: ['job'] },
      bool: false,
    };
    mocks.useParseQuery.mockReturnValue({
      data: { status: 'success', data: ast },
      isPending: false,
      isLoading: false,
      error: null,
    });
    render(<PromQLEditor completeConfig={{}} datasource={datasource} value="foo * ignoring() group_left(job) bar" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show resolved query' }));

    expect(screen.getByTestId('interpolated-query')).toHaveTextContent('foo * ignoring() group_left(job) bar');
  });

  it('follows the query being edited, before it is committed on blur', () => {
    vi.useFakeTimers();
    try {
      render(<PromQLEditor completeConfig={{}} datasource={datasource} value="up" />);
      fireEvent.click(screen.getByRole('button', { name: 'Show resolved query' }));

      fireEvent.change(screen.getByLabelText('PromQL'), { target: { value: 'up{job="$job"}' } });
      expect(screen.getByTestId('interpolated-query')).toHaveTextContent('up{job="api"}');

      // the parse used for the syntax highlighting is debounced
      expect(mocks.useParseQuery).not.toHaveBeenCalledWith('up{job="api"}', datasource, true);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(mocks.useParseQuery).toHaveBeenLastCalledWith('up{job="api"}', datasource, true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('updates the tree view with the query being edited, once the debounce delay has passed', () => {
    vi.useFakeTimers();
    try {
      render(<PromQLEditor completeConfig={{}} datasource={datasource} value="up" />);
      fireEvent.click(screen.getByRole('button', { name: 'Open Tree View' }));
      expect(mocks.useParseQuery).toHaveBeenLastCalledWith('up', datasource, true);

      fireEvent.change(screen.getByLabelText('PromQL'), { target: { value: 'up{job="$job"}' } });
      expect(mocks.useParseQuery).not.toHaveBeenCalledWith('up{job="api"}', datasource, true);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(mocks.useParseQuery).toHaveBeenLastCalledWith('up{job="api"}', datasource, true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not highlight the previous query while the edited query is being parsed', () => {
    // the query client keeps the previous parse result as placeholder data
    mocks.useParseQuery.mockReturnValue({
      data: {
        status: 'success',
        data: {
          type: nodeType.vectorSelector,
          name: 'foo',
          matchers: [],
          offset: 0,
          timestamp: null,
          startOrEnd: null,
        },
      },
      isPlaceholderData: true,
      isPending: false,
      isLoading: false,
      error: null,
    });
    render(<PromQLEditor completeConfig={{}} datasource={datasource} value="bar" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show resolved query' }));

    expect(screen.getByTestId('interpolated-query')).toHaveTextContent('bar');
  });

  it('hides the resolved query with the close button of the panel', () => {
    render(<PromQLEditor completeConfig={{}} datasource={datasource} value="up" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show resolved query' }));

    const closeButtons = screen.getAllByRole('button', { name: 'Hide resolved query' });
    fireEvent.click(closeButtons[closeButtons.length - 1]!);

    expect(screen.queryByTestId('interpolated-query')).not.toBeInTheDocument();
  });

  it('shows one view at a time, switching between the resolved query and the tree view', () => {
    render(<PromQLEditor completeConfig={{}} datasource={datasource} value="up" />);
    fireEvent.click(screen.getByRole('button', { name: 'Show resolved query' }));
    expect(screen.getByTestId('interpolated-query')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open Tree View' }));
    expect(screen.queryByTestId('interpolated-query')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Close Tree View' })[0]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Show resolved query' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Show resolved query' }));
    expect(screen.getByTestId('interpolated-query')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Hide resolved query' })[0]!);
    expect(screen.queryByTestId('interpolated-query')).not.toBeInTheDocument();
  });
});
