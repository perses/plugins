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
import type { ReactElement } from 'react';
import { useState } from 'react';

import { stubClient, stubResponse, stubSchemaSource } from '../test/stubs';
import { AggregationRows } from './AggregationRows';
import type { BuilderSchema } from './builder-schema';
import type { QueryBuilderAggregation } from './query-builder-types';

const SCHEMA: BuilderSchema = {
  source: stubSchemaSource(stubClient(() => stubResponse([]))),
  table: { name: 'otel_traces' },
  time: undefined,
  columns: [],
  mapKeys: [],
  columnOptions: [],
  variableOptions: [],
  isLoading: false,
};

const onChange = vi.fn();

function Harness({ initial }: { initial: QueryBuilderAggregation[] }): ReactElement {
  const [aggregations, setAggregations] = useState(initial);
  return (
    <AggregationRows
      aggregations={aggregations}
      schema={SCHEMA}
      onChange={(next) => {
        onChange(next);
        setAggregations(next);
      }}
    />
  );
}

describe('AggregationRows', () => {
  beforeEach(() => {
    onChange.mockClear();
  });

  it('moves a value before or after the other ones, with its inputs', () => {
    render(
      <Harness
        initial={[
          { function: 'rate', alias: 'rps' },
          { function: 'p95', column: 'Duration', alias: 'slow' },
          { function: 'count' },
        ]}
      />,
    );
    const moveUp = screen.getAllByRole('button', { name: 'Move value up' });
    const moveDown = screen.getAllByRole('button', { name: 'Move value down' });
    // The first value can not go up, nor the last one down.
    expect(moveUp[0]).toBeDisabled();
    expect(moveDown[2]).toBeDisabled();

    fireEvent.click(moveDown[0] as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith([
      { function: 'p95', column: 'Duration', alias: 'slow' },
      { function: 'rate', alias: 'rps' },
      { function: 'count' },
    ]);
    // The inputs follow their value.
    expect(screen.getAllByLabelText('Name').map((input) => (input as HTMLInputElement).value)).toEqual([
      'slow',
      'rps',
      '',
    ]);

    fireEvent.click(screen.getAllByRole('button', { name: 'Move value up' })[2] as HTMLElement);
    expect(onChange.mock.lastCall?.[0].map((aggregation: QueryBuilderAggregation) => aggregation.function)).toEqual([
      'p95',
      'count',
      'rate',
    ]);
  });

  it('offers no move for the only value of a query', () => {
    render(<Harness initial={[{ function: 'count' }]} />);
    expect(screen.queryByRole('button', { name: 'Move value up' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove value' })).toBeNull();
  });
});
