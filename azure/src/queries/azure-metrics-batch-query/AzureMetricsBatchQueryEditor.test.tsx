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

import type { AzureMetricsBatchQuerySpec } from './azure-metrics-batch-query-types';
import { AzureMetricsBatchQueryEditor } from './AzureMetricsBatchQueryEditor';

vi.mock('@perses-dev/plugin-system', () => ({
  DatasourceSelect: vi.fn(() => null),
}));

const baseValue: AzureMetricsBatchQuerySpec = {
  subscriptionId: 'sub-1',
  resourceIds: ['res-1'],
  metricNamespace: 'metricNamespace',
  metricNames: ['metric-1'],
};

function getAutocompleteRoot(label: RegExp): HTMLElement {
  return screen.getByLabelText(label).closest('.MuiAutocomplete-root') as HTMLElement;
}

describe('AzureMetricsBatchQueryEditor', () => {
  it('renders the fields from the spec', () => {
    render(
      <AzureMetricsBatchQueryEditor
        value={{
          ...baseValue,
          resourceIds: ['res-1', 'res-2'],
          metricNames: ['metric-1', 'metric-2'],
          aggregations: ['average', 'total'],
          filter: "LUN eq '0'",
          interval: 'PT5M',
          top: 3,
          orderBy: 'total asc',
          rollupBy: 'LUN',
        }}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/Subscription ID/)).toHaveValue(baseValue.subscriptionId);
    expect(screen.getByLabelText(/Metric Namespace/)).toHaveValue(baseValue.metricNamespace);
    expect(screen.getByLabelText(/Filter/)).toHaveValue("LUN eq '0'");
    expect(screen.getByLabelText(/Interval/)).toHaveValue('PT5M');
    expect(screen.getByLabelText(/Top/)).toHaveValue(3);
    expect(screen.getByLabelText(/Order By/)).toHaveValue('total asc');
    expect(screen.getByLabelText(/Rollup By/)).toHaveValue('LUN');

    const resourceIds = getAutocompleteRoot(/Resource IDs/);
    expect(within(resourceIds).getByText('res-1')).toBeInTheDocument();
    expect(within(resourceIds).getByText('res-2')).toBeInTheDocument();
    const metricNames = getAutocompleteRoot(/Metric Names\b/);
    expect(within(metricNames).getByText('metric-1')).toBeInTheDocument();
    expect(within(metricNames).getByText('metric-2')).toBeInTheDocument();
    const aggregations = getAutocompleteRoot(/Aggregations/);
    expect(within(aggregations).getByText('average')).toBeInTheDocument();
    expect(within(aggregations).getByText('total')).toBeInTheDocument();
  });

  it.each([
    [/Subscription ID/, 'subscriptionId', 'sub-2'],
    [/Metric Namespace/, 'metricNamespace', 'newMetricNamespace'],
    [/Filter/, 'filter', "LUN eq '0'"],
    [/Interval/, 'interval', 'PT5M'],
    [/Top/, 'top', 5],
    [/Order By/, 'orderBy', 'total asc'],
    [/Rollup By/, 'rollupBy', 'LUN'],
  ])('commits the field (%s) on blur only', (label: RegExp, field, newValue) => {
    const onChange = vi.fn();
    render(<AzureMetricsBatchQueryEditor value={baseValue} onChange={onChange} />);

    const input = screen.getByLabelText(label);
    fireEvent.change(input, { target: { value: newValue } });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith({ ...baseValue, [field]: newValue });
  });

  it.each([
    ['3.7', 3],
    ['0', 1],
    ['-5', 1],
  ])('commits top input "%s" as the integer %d', (input, expected) => {
    const onChange = vi.fn();
    render(<AzureMetricsBatchQueryEditor value={baseValue} onChange={onChange} />);

    const field = screen.getByLabelText(/Top/);
    fireEvent.change(field, { target: { value: input } });
    fireEvent.blur(field);

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, top: expected });
    expect(field).toHaveValue(expected);
  });

  it.each([
    [/Subscription ID/, 'subscriptionId', 'sub-1'],
    [/Metric Namespace/, 'metricNamespace', 'metricNamespace'],
    [/Filter/, 'filter', "LUN eq '0'"],
    [/Interval/, 'interval', 'PT5M'],
    [/Order By/, 'orderBy', 'total asc'],
    [/Rollup By/, 'rollupBy', 'LUN'],
  ])(
    'commits the string field (%s) input to the trimmed value and updates the input to the new value',
    (label: RegExp, field, value) => {
      const onChange = vi.fn();
      render(<AzureMetricsBatchQueryEditor value={{ ...baseValue, [field]: value }} onChange={onChange} />);

      const input = screen.getByLabelText(label);
      fireEvent.change(input, { target: { value: `  ${value}  ` } });
      fireEvent.blur(input);

      expect(onChange).not.toHaveBeenCalled();
      expect(input).toHaveValue(value);
    },
  );

  it.each([
    [/Filter/, 'filter', "LUN eq '0'", ''],
    [/Interval/, 'interval', 'PT5M', ''],
    [/Order By/, 'orderBy', 'total asc', ''],
    [/Rollup By/, 'rollupBy', 'LUN', ''],
  ])(
    'unsets an optional string field (%s) when it is cleared (or whitespace only)',
    (label: RegExp, field, initialValue, expectedValue) => {
      const onChange = vi.fn();
      render(<AzureMetricsBatchQueryEditor value={{ ...baseValue, [field]: initialValue }} onChange={onChange} />);

      const input = screen.getByLabelText(label);
      fireEvent.change(input, { target: { value: '' } });
      fireEvent.blur(input);

      expect(onChange).toHaveBeenCalledWith({ ...baseValue, [field]: undefined });
      expect(input).toHaveValue(expectedValue);

      fireEvent.change(input, { target: { value: '   ' } });
      fireEvent.blur(input);

      expect(onChange).toHaveBeenCalledWith({ ...baseValue, [field]: undefined });
      expect(input).toHaveValue(expectedValue);
    },
  );

  it('unsets an optional integer field (Top) when it is cleared', () => {
    const onChange = vi.fn();
    render(<AzureMetricsBatchQueryEditor value={{ ...baseValue, top: 5 }} onChange={onChange} />);

    const input = screen.getByLabelText(/Top/);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, top: undefined });
    expect(input).toHaveValue(null); // The test framework converts '' into null for 'number' inputs
  });

  it.each([
    [/Subscription ID/, 'subscriptionId', 'sub-2'],
    [/Metric Namespace/, 'metricNamespace', 'newMetricNamespace'],
    [/Filter/, 'filter', "LUN eq '0'"],
    [/Interval/, 'interval', 'PT5M'],
    [/Order By/, 'orderBy', 'total asc'],
    [/Rollup By/, 'rollupBy', 'LUN'],
  ])(
    'does not call onChange on blur when a string field (%s) is unchanged (including whitespace)',
    (label: RegExp, field, value) => {
      const onChange = vi.fn();
      render(<AzureMetricsBatchQueryEditor value={{ ...baseValue, [field]: value }} onChange={onChange} />);

      fireEvent.blur(screen.getByLabelText(label));
      expect(onChange).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText(label), { target: { value: `  ${value}  ` } });
      fireEvent.blur(screen.getByLabelText(label));
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it('does not call onChange on blur when an integer field (Top) is unchanged', () => {
    const onChange = vi.fn();
    render(<AzureMetricsBatchQueryEditor value={{ ...baseValue, top: 5 }} onChange={onChange} />);

    fireEvent.blur(screen.getByLabelText(/Top/));
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    [/Resource IDs/, 'resourceIds', ['res-1'], 'res-2'],
    [/Metric Names\b/, 'metricNames', ['metric-1'], 'metric-2'],
  ])('adds a new value on a field (%s) when one is typed and confirmed', (label: RegExp, field, oldValue, newValue) => {
    const onChange = vi.fn();
    render(<AzureMetricsBatchQueryEditor value={baseValue} onChange={onChange} />);

    const input = screen.getByLabelText(label);
    fireEvent.change(input, { target: { value: newValue } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, [field]: [...oldValue, newValue] });
  });

  it.each([
    [/Resource IDs/, 'resourceIds', ['res-1'], 'res-2'],
    [/Metric Names\b/, 'metricNames', ['metric-1'], 'metric-2'],
  ])(
    'adds a new value on a field (%s) when one is typed and the field loses focus',
    (label: RegExp, field, oldValue, newValue) => {
      const onChange = vi.fn();
      render(<AzureMetricsBatchQueryEditor value={baseValue} onChange={onChange} />);

      const input = screen.getByLabelText(label);
      fireEvent.change(input, { target: { value: newValue } });
      fireEvent.blur(input);

      expect(onChange).toHaveBeenCalledWith({ ...baseValue, [field]: [...oldValue, newValue] });
    },
  );

  it.each([[/Resource IDs/], [/Metric Names\b/]])(
    'does not commit a change on a field (%s) when it loses focus with no typed value',
    (label: RegExp) => {
      const onChange = vi.fn();
      render(<AzureMetricsBatchQueryEditor value={baseValue} onChange={onChange} />);

      fireEvent.blur(screen.getByLabelText(label));

      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it('adds an aggregation when an option is selected', () => {
    const onChange = vi.fn();
    render(<AzureMetricsBatchQueryEditor value={baseValue} onChange={onChange} />);

    fireEvent.keyDown(screen.getByLabelText(/Aggregations/), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('option', { name: 'maximum' }));

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, aggregations: ['maximum'] });
  });

  it('unsets aggregation when the last one is removed', () => {
    const onChange = vi.fn();
    render(<AzureMetricsBatchQueryEditor value={{ ...baseValue, aggregations: ['total'] }} onChange={onChange} />);

    fireEvent.keyDown(screen.getByLabelText(/Aggregations/), { key: 'Backspace' });

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, aggregations: undefined });
  });

  it('toggles single point', () => {
    const onChange = vi.fn();
    render(<AzureMetricsBatchQueryEditor value={baseValue} onChange={onChange} />);

    fireEvent.click(screen.getByRole('checkbox', { name: /Single Point/ }));

    expect(onChange).toHaveBeenCalledWith({ ...baseValue, singlePoint: true });
  });

  it('disables the interval and enables flatten metrics when single point is set', () => {
    render(<AzureMetricsBatchQueryEditor value={{ ...baseValue, singlePoint: true }} onChange={vi.fn()} />);

    expect(screen.getByLabelText(/Interval/)).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Flatten Metrics/ })).toBeEnabled();
  });

  it('enables the interval and disables flatten metrics when single point is not set', () => {
    render(<AzureMetricsBatchQueryEditor value={baseValue} onChange={vi.fn()} />);

    expect(screen.getByLabelText(/Interval/)).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: /Flatten Metrics/ })).toBeDisabled();
  });

  it('toggles flatten metrics when single point is set', () => {
    const onChange = vi.fn();
    const value = { ...baseValue, singlePoint: true };
    render(<AzureMetricsBatchQueryEditor value={value} onChange={onChange} />);

    fireEvent.click(screen.getByRole('checkbox', { name: /Flatten Metrics/ }));

    expect(onChange).toHaveBeenCalledWith({ ...value, flattenMetrics: true });
  });
});
