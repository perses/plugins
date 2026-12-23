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

import { EditorView } from '@codemirror/view';
import type * as PluginSystemModule from '@perses-dev/plugin-system';
import { fireEvent, render } from '@testing-library/react';
import type { ReactElement } from 'react';

import { PrometheusPromQLVariableEditor } from './prometheus-variables';

vi.mock('@perses-dev/plugin-system', async (importOriginal) => ({
  ...(await importOriginal<typeof PluginSystemModule>()),
  DatasourceSelect: (): ReactElement => <div />,
  useDatasourceClient: (): object => ({ data: undefined }),
  useDatasourceSelectValueToSelector: (value: unknown): unknown => value,
  useReplaceVariablesInString: (value?: string): string | undefined => value,
}));

// In the tests, this package loads its own copy of @codemirror/state, which the editor rejects
vi.mock('@prometheus-io/codemirror-promql', () => ({
  PromQLExtension: class {
    activateLinter = (): this => this;
    setComplete = (): this => this;
    asExtension = (): [] => [];
  },
}));

vi.mock('../components/query', () => ({
  useParseQuery: (): object => ({ data: undefined, isPending: false, isLoading: false, error: null }),
  useFormatQuery: (): object => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
}));

describe('PrometheusPromQLVariableEditor', () => {
  it('keeps the line breaks of the query on blur', () => {
    const onChange = vi.fn();
    const expr = '  foo\nand\n  bar';
    const { container } = render(
      <PrometheusPromQLVariableEditor value={{ expr, labelName: 'job' }} onChange={onChange} />,
    );

    fireEvent.blur(EditorView.findFromDOM(container)!.contentDOM);
    expect(onChange).toHaveBeenLastCalledWith({ expr, labelName: 'job' });
  });
});
