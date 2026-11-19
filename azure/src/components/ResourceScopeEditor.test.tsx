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

const subscriptionsField = (): HTMLElement | null => screen.queryByRole('combobox', { name: /Subscriptions/ });
const managementGroupsField = (): HTMLElement | null => screen.queryByRole('combobox', { name: /Management Groups/ });

describe('ResourceScopeEditor', () => {
  it('defaults to None with no input shown when nothing is set', () => {
    render(<ResourceScopeEditor onChange={vi.fn()} />);

    expect(screen.getByRole('radio', { name: 'None' })).toBeChecked();
    expect(subscriptionsField()).not.toBeInTheDocument();
    expect(managementGroupsField()).not.toBeInTheDocument();
  });

  it('commits undefined scopes and hides both inputs when None is selected while a value is in the spec', () => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor subscriptions={['sub-1']} onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: 'None' }));

    expect(onChange).toHaveBeenCalledWith({ subscriptions: undefined, managementGroups: undefined });
    expect(subscriptionsField()).not.toBeInTheDocument();
    expect(managementGroupsField()).not.toBeInTheDocument();
  });

  it('restores the local value after switching to None and back', () => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor subscriptions={['sub-1']} onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: 'None' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Subscriptions' }));

    expect(onChange).toHaveBeenLastCalledWith({ subscriptions: ['sub-1'], managementGroups: undefined });
  });

  it('does not commit a change when switching from None to Subscriptions with an empty local value', () => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Subscriptions' }));

    expect(subscriptionsField()).toBeInTheDocument();
    expect(managementGroupsField()).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not commit a change when switching from None to Management Groups with an empty local value', () => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Management Groups' }));

    expect(managementGroupsField()).toBeInTheDocument();
    expect(subscriptionsField()).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows only the subscriptions field when subscriptions are set', () => {
    render(<ResourceScopeEditor subscriptions={['sub-1', 'sub-2']} onChange={vi.fn()} />);

    const root = subscriptionsField()?.closest('.MuiAutocomplete-root') as HTMLElement;
    expect(within(root).getByText('sub-1')).toBeInTheDocument();
    expect(within(root).getByText('sub-2')).toBeInTheDocument();
    expect(managementGroupsField()).not.toBeInTheDocument();
  });

  it('shows only the management groups field when management groups are set', () => {
    render(<ResourceScopeEditor managementGroups={['mg-1', 'mg-2']} onChange={vi.fn()} />);

    expect(screen.getByRole('radio', { name: 'Management Groups' })).toBeChecked();
    const root = managementGroupsField()?.closest('.MuiAutocomplete-root') as HTMLElement;
    expect(within(root).getByText('mg-1')).toBeInTheDocument();
    expect(within(root).getByText('mg-2')).toBeInTheDocument();
    expect(subscriptionsField()).not.toBeInTheDocument();
  });

  it('clears the previously selected field when switching', () => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor subscriptions={['sub-1']} onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Management Groups' }));

    expect(onChange).toHaveBeenCalledWith({ subscriptions: undefined, managementGroups: undefined });
    expect(managementGroupsField()).toBeInTheDocument();
  });

  it('retains the value of the hidden field when switching back and forth', () => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor subscriptions={['sub-1']} onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Management Groups' }));
    const input = screen.getByRole('combobox', { name: /Management Groups/ });
    fireEvent.change(input, { target: { value: 'mg-1' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    fireEvent.click(screen.getByRole('radio', { name: 'Subscriptions' }));
    const subsRoot = subscriptionsField()?.closest('.MuiAutocomplete-root') as HTMLElement;
    expect(within(subsRoot).getByText('sub-1')).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith({ subscriptions: ['sub-1'], managementGroups: undefined });

    fireEvent.click(screen.getByRole('radio', { name: 'Management Groups' }));
    const mgsRoot = managementGroupsField()?.closest('.MuiAutocomplete-root') as HTMLElement;
    expect(within(mgsRoot).getByText('mg-1')).toBeInTheDocument();
    expect(onChange).toHaveBeenLastCalledWith({ subscriptions: undefined, managementGroups: ['mg-1'] });
  });

  it.each([
    ['Subscriptions', 'subscriptions', 'sub-1'],
    ['Management Groups', 'managementGroups', 'mg-1'],
  ])('commits only the %s field when a value is added', (optionName, field, newValue) => {
    const onChange = vi.fn();
    render(<ResourceScopeEditor onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: optionName }));
    const input = screen.getByRole('combobox', { name: optionName });
    fireEvent.change(input, { target: { value: newValue } });
    fireEvent.keyDown(input, { key: 'Enter' });

    const committed = onChange.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(committed[field]).toEqual([newValue]);
    const otherField = field === 'subscriptions' ? 'managementGroups' : 'subscriptions';
    expect(committed[otherField]).toBeUndefined();
  });
});
