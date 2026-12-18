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

import { ResourceScopeEditor } from './ResourceScopeEditor';

function comboboxField(name: string): HTMLElement | null {
  return screen.queryByRole('combobox', { name: new RegExp(name, 'i') });
}

function removeValue(optionName: string, value: string): void {
  const root = comboboxField(optionName)?.closest('.MuiAutocomplete-root') as HTMLElement;
  const chip = within(root).getByText(value).closest('.MuiChip-root') as HTMLElement;
  fireEvent.click(chip.querySelector('.MuiChip-deleteIcon') as Element);
}

describe('ResourceScopeEditor', () => {
  it('defaults to None with no input shown when nothing is set', () => {
    render(<ResourceScopeEditor onChange={vi.fn()} scopes={{}} />);

    expect(screen.getByRole('radio', { name: 'None' })).toBeChecked();
    expect(comboboxField('Subscriptions')).not.toBeInTheDocument();
    expect(comboboxField('Management Groups')).not.toBeInTheDocument();
  });

  it('shows only the subscriptions field when subscriptions are set', () => {
    render(<ResourceScopeEditor scopes={{ subscriptions: ['sub-1', 'sub-2'] }} onChange={vi.fn()} />);

    expect(screen.getByRole('radio', { name: 'Subscriptions' })).toBeChecked();
    const root = comboboxField('Subscriptions')?.closest('.MuiAutocomplete-root') as HTMLElement;
    expect(within(root).getByText('sub-1')).toBeInTheDocument();
    expect(within(root).getByText('sub-2')).toBeInTheDocument();
    expect(comboboxField('Management Groups')).not.toBeInTheDocument();
  });

  it('shows only the management groups field when management groups are set', () => {
    render(<ResourceScopeEditor scopes={{ managementGroups: ['mg-1', 'mg-2'] }} onChange={vi.fn()} />);

    expect(screen.getByRole('radio', { name: 'Management Groups' })).toBeChecked();
    const root = comboboxField('Management Groups')?.closest('.MuiAutocomplete-root') as HTMLElement;
    expect(within(root).getByText('mg-1')).toBeInTheDocument();
    expect(within(root).getByText('mg-2')).toBeInTheDocument();
    expect(comboboxField('Subscriptions')).not.toBeInTheDocument();
  });

  it.each([
    ['Subscriptions', 'Management Groups'],
    ['Management Groups', 'Subscriptions'],
  ])('does not commit a change when switching from None to %s with no further input', (scope, otherScope) => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor scopes={{}} onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: scope }));

    expect(comboboxField(scope)).toBeInTheDocument();
    expect(comboboxField(otherScope)).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ['Subscriptions', 'subscriptions'],
    ['Management Groups', 'managementGroups'],
  ])('immediately commits a change when switching from %s to None', (scope, key) => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor scopes={{ [key]: ['value-1'] }} onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: 'None' }));

    expect(onChange).toHaveBeenCalledWith({ subscriptions: undefined, managementGroups: undefined });
    expect(comboboxField('Subscriptions')).not.toBeInTheDocument();
    expect(comboboxField('Management Groups')).not.toBeInTheDocument();
  });

  it('prefers showing the subscriptions field when both subscriptions and management groups are set', () => {
    render(
      <ResourceScopeEditor scopes={{ subscriptions: ['sub-1'], managementGroups: ['mg-1'] }} onChange={vi.fn()} />,
    );

    expect(screen.getByRole('radio', { name: 'Subscriptions' })).toBeChecked();
    const root = comboboxField('Subscriptions')?.closest('.MuiAutocomplete-root') as HTMLElement;
    expect(within(root).getByText('sub-1')).toBeInTheDocument();
    expect(comboboxField('Management Groups')).not.toBeInTheDocument();
  });

  it.each([
    ['Subscriptions', 'subscriptions', 'sub-1'],
    ['Management Groups', 'managementGroups', 'mg-1'],
  ])('commits only the %s field when a value is added', (optionName, field, newValue) => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor scopes={{}} onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: optionName }));
    const input = screen.getByRole('combobox', { name: optionName });
    fireEvent.change(input, { target: { value: newValue } });
    fireEvent.keyDown(input, { key: 'Enter' });

    const committed = onChange.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(committed[field]).toEqual([newValue]);
    const otherField = field === 'subscriptions' ? 'managementGroups' : 'subscriptions';
    expect(committed[otherField]).toBeUndefined();
  });

  it.each([
    ['Subscriptions', 'subscriptions', 'managementGroups', ['sub-1', 'sub-2', 'sub-3'], 'sub-2', ['sub-1', 'sub-3']],
    ['Subscriptions', 'subscriptions', 'managementGroups', ['sub-1', 'sub-2', 'sub-3'], 'sub-1', ['sub-2', 'sub-3']],
    ['Management Groups', 'managementGroups', 'subscriptions', ['mg-1', 'mg-2', 'mg-3'], 'mg-2', ['mg-1', 'mg-3']],
    ['Management Groups', 'managementGroups', 'subscriptions', ['mg-1', 'mg-2', 'mg-3'], 'mg-3', ['mg-1', 'mg-2']],
  ])(
    'commits the remaining %s when one is removed from a list of many',
    (optionName, field, otherField, initial, removed, remaining) => {
      const onChange = vi.fn();
      render(<ResourceScopeEditor scopes={{ [field]: initial }} onChange={onChange} />);

      removeValue(optionName, removed);

      expect(onChange).toHaveBeenCalledTimes(1);
      const committed = onChange.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(committed[field]).toEqual(remaining);
      expect(committed[otherField]).toBeUndefined();
    },
  );

  it.each([
    ['Subscriptions', 'subscriptions', 'managementGroups', 'sub-1'],
    ['Management Groups', 'managementGroups', 'subscriptions', 'mg-1'],
  ])('commits undefined for %s when the last element is removed', (optionName, field, otherField, value) => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor scopes={{ [field]: [value] }} onChange={onChange} />);

    removeValue(optionName, value);

    expect(onChange).toHaveBeenCalledTimes(1);
    const committed = onChange.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(committed[field]).toBeUndefined();
    expect(committed[otherField]).toBeUndefined();
  });

  it.each([
    ['Subscriptions', 'subscriptions', 'sub-1'],
    ['Management Groups', 'managementGroups', 'mg-1'],
  ])(
    'The current scope remains visible when the last %s element is removed and the spec is updated',
    (optionName, field, value) => {
      const onChange = vi.fn();
      const { rerender } = render(<ResourceScopeEditor scopes={{ [field]: [value] }} onChange={onChange} />);

      removeValue(optionName, value);
      rerender(
        <ResourceScopeEditor scopes={onChange.mock.calls[0]?.[0] as Record<string, string[]>} onChange={onChange} />,
      );

      expect(screen.getByRole('radio', { name: optionName })).toBeChecked();
      expect(comboboxField(optionName)).toBeInTheDocument();
      const root = comboboxField(optionName)?.closest('.MuiAutocomplete-root') as HTMLElement;
      expect(within(root).queryByText(value)).not.toBeInTheDocument();
    },
  );

  it('does not show the configured scope caption when the viewed scope matches the spec', () => {
    render(<ResourceScopeEditor scopes={{ subscriptions: ['sub-1'] }} onChange={vi.fn()} />);

    expect(screen.queryByText(/Currently configured for scope/)).not.toBeInTheDocument();
  });

  it.each([
    ['Subscriptions', 'None', {}],
    ['None', 'Subscriptions', { subscriptions: ['sub-1'] }],
    ['None', 'Management Groups', { managementGroups: ['mg-1'] }],
    ['Management Groups', 'Subscriptions', { subscriptions: ['sub-1'] }],
  ])(
    'shows the configured scope caption when viewing %s while the spec is configured for %s',
    (viewedScope, configuredScope, scopes) => {
      render(<ResourceScopeEditor scopes={scopes} onChange={vi.fn()} />);

      fireEvent.click(screen.getByRole('radio', { name: viewedScope }));

      expect(screen.getByText(`Currently configured for scope: ${configuredScope}`)).toBeInTheDocument();
    },
  );

  it('hides the configured scope caption when switching back to the configured scope', () => {
    render(<ResourceScopeEditor scopes={{ subscriptions: ['sub-1'] }} onChange={vi.fn()} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Management Groups' }));
    expect(screen.getByText('Currently configured for scope: Subscriptions')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Subscriptions' }));
    expect(screen.queryByText(/Currently configured for scope/)).not.toBeInTheDocument();
  });

  it.each([
    ['Subscriptions', 'subscriptions', 'sub-1'],
    ['Management Groups', 'managementGroups', 'mg-1'],
  ])('commits the typed %s value when the field loses focus', (optionName, field, newValue) => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor scopes={{}} onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: optionName }));
    const input = screen.getByRole('combobox', { name: optionName });
    fireEvent.change(input, { target: { value: newValue } });
    fireEvent.blur(input);

    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ [field]: [newValue] }));
  });

  it.each([
    ['Subscriptions', 'subscriptions', 'sub-1'],
    ['Management Groups', 'managementGroups', 'mg-1'],
  ])(
    'switches to the correct scope and displays the new value when the control is re-rendered with spec changes from None to %s',
    (optionName, field, newValue) => {
      const onChange = vi.fn();
      const scopes = { [field]: [newValue] };
      const { rerender } = render(<ResourceScopeEditor scopes={{}} onChange={onChange} />);

      expect(screen.getByRole('radio', { name: 'None' })).toBeChecked();
      expect(comboboxField('Subscriptions')).not.toBeInTheDocument();
      expect(comboboxField('Management Groups')).not.toBeInTheDocument();
      rerender(<ResourceScopeEditor scopes={scopes} onChange={onChange} />);

      expect(screen.getByRole('radio', { name: optionName })).toBeChecked();
      const root = comboboxField(optionName)?.closest('.MuiAutocomplete-root') as HTMLElement;
      expect(within(root).getByText(newValue)).toBeInTheDocument();
    },
  );

  it.each([
    ['Subscriptions', 'subscriptions', 'sub-1'],
    ['Management Groups', 'managementGroups', 'mg-1'],
  ])(
    'switches to None when the control is re-rendered with spec changes from %s to None',
    (optionName, field, value) => {
      const onChange = vi.fn();
      const scopes = { [field]: [value] };
      const { rerender } = render(<ResourceScopeEditor scopes={scopes} onChange={onChange} />);

      expect(screen.getByRole('radio', { name: optionName })).toBeChecked();
      rerender(<ResourceScopeEditor scopes={{}} onChange={onChange} />);

      expect(screen.getByRole('radio', { name: 'None' })).toBeChecked();
      expect(comboboxField('Subscriptions')).not.toBeInTheDocument();
      expect(comboboxField('Management Groups')).not.toBeInTheDocument();
    },
  );

  it.each([
    ['Management Groups', 'Subscriptions', 'subscriptions', 'sub-1', 'managementGroups', 'mg-1'],
    ['Subscriptions', 'Management Groups', 'managementGroups', 'mg-1', 'subscriptions', 'sub-1'],
  ])(
    'switches to %s when the control is re-rendered with spec changes from %s',
    (targetScopeName, initialScopeName, initialField, initialValue, targetField, targetValue) => {
      const onChange = vi.fn();
      const initialScopes = { [initialField]: [initialValue] };
      const { rerender } = render(<ResourceScopeEditor scopes={initialScopes} onChange={onChange} />);

      expect(screen.getByRole('radio', { name: initialScopeName })).toBeChecked();
      rerender(<ResourceScopeEditor scopes={{ [targetField]: [targetValue] }} onChange={onChange} />);

      expect(screen.getByRole('radio', { name: targetScopeName })).toBeChecked();
      const root = comboboxField(targetScopeName)?.closest('.MuiAutocomplete-root') as HTMLElement;
      expect(within(root).getByText(targetValue)).toBeInTheDocument();
    },
  );
});
