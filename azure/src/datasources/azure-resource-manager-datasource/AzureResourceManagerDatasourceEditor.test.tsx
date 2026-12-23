// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// https://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import { fireEvent, render, screen } from '@testing-library/react';

import { AzureResourceManagerDatasourceEditor } from './AzureResourceManagerDatasourceEditor';

vi.mock('@perses-dev/plugin-system', () => ({
  HTTPSettingsEditor: vi.fn(() => null),
}));

const baseValue = { directUrl: 'https://management.azure.com' };

describe('AzureResourceManagerDatasourceEditor', () => {
  it('renders the fields from the spec', () => {
    render(
      <AzureResourceManagerDatasourceEditor value={{ ...baseValue, maxRequestsPerQuery: 7 }} onChange={vi.fn()} />,
    );

    expect(screen.getByLabelText(/Max requests per query/)).toHaveValue(7);
  });

  it('commits a numeric max requests per query on blur', () => {
    const onChange = vi.fn();
    render(<AzureResourceManagerDatasourceEditor value={baseValue} onChange={onChange} />);

    const input = screen.getByLabelText(/Max requests per query/);
    fireEvent.change(input, { target: { value: '10' } });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith({ ...baseValue, maxRequestsPerQuery: 10 });
  });

  it.each([
    ['3.7', 3],
    ['0', 1],
    ['-5', 1],
  ])('commits max requests per query input %s as the integer %d', (input, expected) => {
    const onChange = vi.fn();
    render(<AzureResourceManagerDatasourceEditor value={baseValue} onChange={onChange} />);

    const field = screen.getByLabelText(/Max requests per query/);
    fireEvent.change(field, { target: { value: input } });
    fireEvent.blur(field);

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, maxRequestsPerQuery: expected });
    expect(field).toHaveValue(expected);
  });

  it('unsets max requests per query when the field is cleared', () => {
    const onChange = vi.fn();
    render(
      <AzureResourceManagerDatasourceEditor value={{ ...baseValue, maxRequestsPerQuery: 7 }} onChange={onChange} />,
    );

    const input = screen.getByLabelText(/Max requests per query/);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, maxRequestsPerQuery: undefined });
    expect(input).toHaveValue(null); // The test framework converts '' into null for 'number' inputs
  });

  it('does not call onChange on blur when max requests per query is unchanged', () => {
    const onChange = vi.fn();
    render(
      <AzureResourceManagerDatasourceEditor value={{ ...baseValue, maxRequestsPerQuery: 7 }} onChange={onChange} />,
    );

    fireEvent.blur(screen.getByLabelText(/Max requests per query/));

    expect(onChange).not.toHaveBeenCalled();
  });
});
