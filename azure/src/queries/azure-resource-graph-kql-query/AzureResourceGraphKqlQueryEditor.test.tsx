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

import { fireEvent, render, screen, within } from '@testing-library/react';

import { AzureResourceGraphKqlQueryEditor } from './AzureResourceGraphKqlQueryEditor';

vi.mock('@perses-dev/plugin-system', () => ({
  DatasourceSelect: vi.fn(() => null),
}));

const baseValue = { kqlQuery: 'Resources | distinct name' };

function getAutocompleteRoot(label: RegExp): HTMLElement {
  return screen.getByRole('combobox', { name: label }).closest('.MuiAutocomplete-root') as HTMLElement;
}

describe('AzureResourceGraphKqlQueryEditor', () => {
  it('renders the fields from the spec', () => {
    render(
      <AzureResourceGraphKqlQueryEditor
        value={{ ...baseValue, subscriptions: ['sub-1', 'sub-2'] }}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/KQL Query/)).toHaveValue(baseValue.kqlQuery);
    const autocomplete = getAutocompleteRoot(/Subscriptions/);
    expect(within(autocomplete).getByText('sub-1')).toBeInTheDocument();
    expect(within(autocomplete).getByText('sub-2')).toBeInTheDocument();
  });

  it('renders management groups from the spec', () => {
    render(
      <AzureResourceGraphKqlQueryEditor
        value={{ ...baseValue, managementGroups: ['mg-1', 'mg-2'] }}
        onChange={vi.fn()}
      />,
    );

    const mgAutocomplete = getAutocompleteRoot(/Management Groups/);
    expect(within(mgAutocomplete).getByText('mg-1')).toBeInTheDocument();
    expect(within(mgAutocomplete).getByText('mg-2')).toBeInTheDocument();
  });

  it('shows only the subscriptions field when subscriptions are set', () => {
    render(<AzureResourceGraphKqlQueryEditor value={{ ...baseValue, subscriptions: ['sub-1'] }} onChange={vi.fn()} />);

    expect(screen.getByRole('combobox', { name: /Subscriptions/ })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /Management Groups/ })).not.toBeInTheDocument();
  });

  it('shows only the management groups field when management groups are set', () => {
    render(
      <AzureResourceGraphKqlQueryEditor value={{ ...baseValue, managementGroups: ['mg-1'] }} onChange={vi.fn()} />,
    );

    expect(screen.getByRole('combobox', { name: /Management Groups/ })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /Subscriptions/ })).not.toBeInTheDocument();
  });

  it.each([[/KQL Query/, 'kqlQuery', 'Resources | distinct name', 'Resources | take 5']])(
    'commits the field (%s) on blur only',
    (label: RegExp, field, oldValue, newValue) => {
      const onChange = vi.fn();
      render(<AzureResourceGraphKqlQueryEditor value={{ ...baseValue, [field]: oldValue }} onChange={onChange} />);

      const input = screen.getByLabelText(label);
      fireEvent.change(input, { target: { value: newValue } });
      expect(onChange).not.toHaveBeenCalled();

      fireEvent.blur(input);
      expect(onChange).toHaveBeenCalledWith({ ...baseValue, [field]: newValue });
    },
  );

  it('commits the string field KQL Query input to the trimmed value and updates the input to the new value', () => {
    const onChange = vi.fn();
    render(<AzureResourceGraphKqlQueryEditor value={baseValue} onChange={onChange} />);

    const input = screen.getByLabelText(/KQL Query/);
    fireEvent.change(input, { target: { value: `  ${baseValue.kqlQuery}  ` } });
    fireEvent.blur(input);

    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveValue(baseValue.kqlQuery);
  });

  it.each([[/KQL Query/, 'kqlQuery', 'Resources | distinct name']])(
    'does not call onChange on blur when the field (%s) is unchanged (including whitespace)',
    (label: RegExp, field, value) => {
      const onChange = vi.fn();
      render(<AzureResourceGraphKqlQueryEditor value={{ ...baseValue, [field]: value }} onChange={onChange} />);

      fireEvent.blur(screen.getByLabelText(label));
      expect(onChange).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText(label), { target: { value: `  ${value}  ` } });
      fireEvent.blur(screen.getByLabelText(label));
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['Subscriptions', 'subscriptions', 'sub-1'],
    ['Management Groups', 'managementGroups', 'mg-1'],
  ])(
    'adds a value in the field (%s) and unsets the other field when one is typed and confirmed',
    (name: string, field, value) => {
      const onChange = vi.fn();
      render(<AzureResourceGraphKqlQueryEditor value={{ ...baseValue }} onChange={onChange} />);

      fireEvent.click(screen.getByRole('radio', { name }));
      const input = screen.getByRole('combobox', { name });
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(onChange).toHaveBeenCalledWith({
        ...baseValue,
        [field]: [value],
        [field === 'subscriptions' ? 'managementGroups' : 'subscriptions']: undefined,
      });
    },
  );
});
