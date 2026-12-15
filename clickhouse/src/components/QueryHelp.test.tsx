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

import type { QueryHelpKind } from './query-help';
import { QUERY_HELP } from './query-help';
import { QueryHelp } from './QueryHelp';

describe('QueryHelp', () => {
  it('tells what a query returns, depending on what it is written for', () => {
    const { rerender } = render(<QueryHelp kind="time-series" />);
    expect(screen.getByText(/A time series query returns a "time" column/)).toBeInTheDocument();
    expect(screen.getByText('Requests per second of each service, from the traces')).toBeInTheDocument();

    rerender(<QueryHelp kind="table" />);
    expect(screen.getByText(/A query without a time column is a table/)).toBeInTheDocument();
    expect(screen.queryByText('Requests per second of each service, from the traces')).not.toBeInTheDocument();

    rerender(<QueryHelp kind="trace" />);
    expect(screen.getByText(/A trace ID, or a variable holding one, displays the trace/)).toBeInTheDocument();

    rerender(<QueryHelp kind="trace-search" />);
    expect(screen.getByText(/A trace search returns the "TraceId" and the "Timestamp"/)).toBeInTheDocument();
  });

  it('has examples for every kind of query, which start from the time range', () => {
    for (const kind of Object.keys(QUERY_HELP) as QueryHelpKind[]) {
      const { summary, examples } = QUERY_HELP[kind];
      expect(summary).not.toBe('');
      expect(examples.length).toBeGreaterThan(0);
      for (const example of examples) {
        expect(example.query).toContain('$__timeFilter(');
      }
    }
  });

  it('replaces the query with an example', () => {
    const onUseExample = vi.fn();
    render(<QueryHelp kind="logs" onUseExample={onUseExample} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Use this query' })[1] as HTMLElement);

    expect(onUseExample).toHaveBeenCalledWith(QUERY_HELP.logs.examples[1]?.query);
  });

  it('only displays the examples of a query that can not be edited', () => {
    render(<QueryHelp kind="profiles" />);

    expect(screen.queryByRole('button', { name: 'Use this query' })).not.toBeInTheDocument();
    expect(screen.getByText('Macros and variables')).toBeInTheDocument();
  });

  it('explains what the builder writes, without the statements to write by hand', () => {
    render(<QueryHelp kind="logs" isBuilder />);

    expect(screen.getByText(/The builder reads the rows of the table as logs/)).toBeInTheDocument();
    expect(screen.queryByText('Examples and macros')).not.toBeInTheDocument();
  });

  it('leaves the macros out of the help of a second query', () => {
    render(<QueryHelp kind="exemplars" hideMacros />);

    expect(screen.getByText('Examples')).toBeInTheDocument();
    expect(screen.queryByText('Macros and variables')).not.toBeInTheDocument();
  });
});
