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
  return screen.getByLabelText(label).closest('.MuiAutocomplete-root') as HTMLElement;
}

describe('AzureResourceGraphKqlQueryEditor', () => {
  it('renders the fields from the spec', () => {
    render(
      <AzureResourceGraphKqlQueryEditor
        value={{ ...baseValue, subscriptions: ['sub-1', 'sub-2'], managementGroups: ['mg-1', 'mg-2'] }}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/KQL Query/)).toHaveValue(baseValue.kqlQuery);
    const autocomplete = getAutocompleteRoot(/Subscriptions/);
    expect(within(autocomplete).getByText('sub-1')).toBeInTheDocument();
    expect(within(autocomplete).getByText('sub-2')).toBeInTheDocument();
    const mgAutocomplete = getAutocompleteRoot(/Management Groups/);
    expect(within(mgAutocomplete).getByText('mg-1')).toBeInTheDocument();
    expect(within(mgAutocomplete).getByText('mg-2')).toBeInTheDocument();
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

  it.each([[/KQL Query/, 'kqlQuery', 'Resources | distinct name']])(
    'does not call onChange on blur when the field (%s) is unchanged',
    (label: RegExp, field, oldValue) => {
      const onChange = vi.fn();
      render(<AzureResourceGraphKqlQueryEditor value={{ ...baseValue, [field]: oldValue }} onChange={onChange} />);

      fireEvent.blur(screen.getByLabelText(label));

      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it.each([
    [/Subscriptions/, 'subscriptions', 'sub-1'],
    [/Management Groups/, 'managementGroups', 'mg-1'],
  ])('adds a value in the field (%s) when one is typed and confirmed', (label: RegExp, field, value) => {
    const onChange = vi.fn();
    render(<AzureResourceGraphKqlQueryEditor value={{ ...baseValue }} onChange={onChange} />);

    const input = screen.getByLabelText(label);
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, [field]: [value] });
  });
});
