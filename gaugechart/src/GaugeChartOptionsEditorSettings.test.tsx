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

import { ChartsProvider, testChartsTheme } from '@perses-dev/components';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { useCallback, useState } from 'react';

import type { GaugeChartOptions } from './gauge-chart-model';
import { GaugeChartOptionsEditorSettings } from './GaugeChartOptionsEditorSettings';

// Keeps the options in state, like a real parent of this controlled editor
function StatefulGaugeChartOptionsEditorSettings({
  initialValue,
  onChange,
}: {
  initialValue: GaugeChartOptions;
  onChange: (value: GaugeChartOptions) => void;
}): ReactElement {
  const [value, setValue] = useState(initialValue);
  const handleChange = useCallback(
    (next: GaugeChartOptions): void => {
      setValue(next);
      onChange(next);
    },
    [onChange],
  );
  return (
    <ChartsProvider chartsTheme={testChartsTheme}>
      <GaugeChartOptionsEditorSettings value={value} onChange={handleChange} />
    </ChartsProvider>
  );
}

describe('GaugeChartOptionsEditorSettings', () => {
  const renderGaugeChartOptionsEditorSettings = (value: GaugeChartOptions, onChange = vi.fn()): void => {
    render(<StatefulGaugeChartOptionsEditorSettings initialValue={value} onChange={onChange} />);
  };

  it('can modify unit', () => {
    const onChange = vi.fn();
    renderGaugeChartOptionsEditorSettings(
      {
        format: {
          unit: 'decimal',
        },
        calculation: 'first',
      },
      onChange,
    );
    const unitSelector = screen.getByRole('combobox', { name: 'Unit' });
    userEvent.click(unitSelector);
    const yearOption = screen.getByRole('option', {
      name: 'Years',
    });
    userEvent.click(yearOption);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        format: {
          unit: 'years',
        },
      }),
    );
  });

  it('can modify calculation', () => {
    const onChange = vi.fn();
    renderGaugeChartOptionsEditorSettings(
      {
        format: {
          unit: 'days',
        },
        calculation: 'first',
      },
      onChange,
    );
    const calcSelector = screen.getByRole('combobox', { name: 'Calculation' });
    userEvent.click(calcSelector);
    const meanOption = screen.getByRole('option', {
      name: /Average/,
    });
    userEvent.click(meanOption);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        calculation: 'mean',
      }),
    );
  });

  it('can modify max', async () => {
    let maxValue: number | undefined = undefined;
    const onChange = vi.fn((e) => {
      maxValue = e.max;
    });
    renderGaugeChartOptionsEditorSettings(
      {
        format: {
          unit: 'decimal',
        },
        max: 1,
        calculation: 'last-number',
      },
      onChange,
    );
    const maxInput = await screen.findByRole('spinbutton', { name: /Max/ });
    expect(maxInput).toBeInTheDocument();
    userEvent.clear(maxInput);
    userEvent.type(maxInput, '5');
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(maxValue).toBe(5);
  });

  it('ring controls are hidden when mode is omitted or classic', () => {
    renderGaugeChartOptionsEditorSettings({
      calculation: 'last-number',
      format: { unit: 'decimal' },
    });
    expect(screen.queryByRole('group', { name: 'Ring layout' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Show threshold ring' })).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: /Start angle/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: /End angle/ })).not.toBeInTheDocument();
  });

  it('ring controls are hidden when mode is explicitly classic', () => {
    renderGaugeChartOptionsEditorSettings({
      calculation: 'last-number',
      format: { unit: 'decimal' },
      mode: 'classic',
    });
    expect(screen.queryByRole('group', { name: 'Ring layout' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Show threshold ring' })).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: /Start angle/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: /End angle/ })).not.toBeInTheDocument();
  });

  it('renders ring controls in a dedicated Ring group', () => {
    const { unmount } = render(
      <StatefulGaugeChartOptionsEditorSettings
        initialValue={{
          calculation: 'last-number',
          format: { unit: 'decimal' },
          mode: 'ring',
        }}
        onChange={vi.fn()}
      />,
    );

    const ringHeading = screen.getByRole('heading', { name: 'Ring' });
    expect(ringHeading).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Ring layout' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Show threshold ring' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /Start angle/ })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /End angle/ })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /Thickness/ })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Round cap' })).toBeInTheDocument();

    unmount();
    render(
      <StatefulGaugeChartOptionsEditorSettings
        initialValue={{
          calculation: 'last-number',
          format: { unit: 'decimal' },
          mode: 'classic',
        }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole('heading', { name: 'Ring' })).not.toBeInTheDocument();
  });

  it('switching to ring mode reveals ring controls and updates spec.mode', async () => {
    const onChange = vi.fn();
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
      },
      onChange,
    );
    // Initially ring controls should not be visible
    expect(screen.queryByRole('group', { name: 'Ring layout' })).not.toBeInTheDocument();

    // Click on Ring button
    const modeButtons = screen.getAllByRole('button');
    const ringButton = modeButtons.find((btn) => btn.textContent === 'Ring');
    expect(ringButton).toBeInTheDocument();
    await userEvent.click(ringButton!);

    // Should have called onChange with mode: 'ring'
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'ring',
      }),
    );

    // Wait for ring controls to appear
    const ringLayoutControls = await screen.findByRole('group', { name: 'Ring layout' });
    expect(ringLayoutControls).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Show threshold ring' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /Start angle/ })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /End angle/ })).toBeInTheDocument();
  });

  it('ring layout can be changed from stack to concentric', async () => {
    const onChange = vi.fn();
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
        ring: { layout: 'stack' },
      },
      onChange,
    );

    const ringLayoutButtons = screen.getByRole('group', { name: 'Ring layout' });
    const concentricButton = Array.from(ringLayoutButtons.querySelectorAll('button')).find(
      (btn) => btn.textContent === 'Concentric',
    );
    expect(concentricButton).toBeInTheDocument();
    await userEvent.click(concentricButton!);

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        ring: expect.objectContaining({
          layout: 'concentric',
        }),
      }),
    );
  });

  it('show threshold ring switch can be toggled', async () => {
    const onChange = vi.fn();
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
        ring: { showThresholds: false },
      },
      onChange,
    );

    const thresholdSwitch = screen.getByRole('checkbox', { name: 'Show threshold ring' });
    expect(thresholdSwitch).toBeInTheDocument();
    await userEvent.click(thresholdSwitch);

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        ring: expect.objectContaining({
          showThresholds: true,
        }),
      }),
    );
  });

  it('provides human-readable arc presets and preserves ring options', async () => {
    const onChange = vi.fn();
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
        ring: { thickness: 14 },
      },
      onChange,
    );

    const preset = screen.getByRole('combobox', { name: 'Arc preset' });
    expect(preset).toHaveTextContent('Full circle');
    await userEvent.click(preset);
    await userEvent.click(screen.getByRole('option', { name: 'Right semicircle' }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        ring: {
          thickness: 14,
          startAngle: 90,
          endAngle: -90,
        },
      }),
    );
  });

  it('provides a left quarter-circle arc preset', async () => {
    const onChange = vi.fn();
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
      },
      onChange,
    );

    await userEvent.click(screen.getByRole('combobox', { name: 'Arc preset' }));
    await userEvent.click(screen.getByRole('option', { name: 'Left quarter circle' }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        ring: {
          startAngle: -180,
          endAngle: -270,
        },
      }),
    );
  });

  it('switches from a matching preset to custom after numeric angle edits', async () => {
    const onChange = vi.fn();
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
        ring: { startAngle: 180, endAngle: 0 },
      },
      onChange,
    );

    expect(screen.getByRole('combobox', { name: 'Arc preset' })).toHaveTextContent('Top semicircle');
    const startAngleInput = screen.getByRole('spinbutton', { name: /Start angle/ });
    await userEvent.clear(startAngleInput);
    await userEvent.type(startAngleInput, '170');

    expect(screen.getByRole('combobox', { name: 'Arc preset' })).toHaveTextContent('Custom');
  });

  it('shows degree indicators for angle inputs', () => {
    renderGaugeChartOptionsEditorSettings({
      calculation: 'last-number',
      format: { unit: 'decimal' },
      mode: 'ring',
    });

    expect(screen.getAllByText('°')).toHaveLength(2);
  });

  it('start angle can be modified', async () => {
    let startAngleValue: number | undefined = undefined;
    const onChange = vi.fn((e) => {
      startAngleValue = e.ring?.startAngle;
    });
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
        ring: { startAngle: 90 },
      },
      onChange,
    );

    const startAngleInput = screen.getByRole('spinbutton', { name: /Start angle/ });
    expect(startAngleInput).toBeInTheDocument();
    await userEvent.clear(startAngleInput);
    await userEvent.type(startAngleInput, '180');

    expect(onChange).toHaveBeenCalled();
    expect(startAngleValue).toBe(180);
  });

  it('end angle can be modified', async () => {
    let endAngleValue: number | undefined = undefined;
    const onChange = vi.fn((e) => {
      endAngleValue = e.ring?.endAngle;
    });
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
        ring: { endAngle: -270 },
      },
      onChange,
    );

    const endAngleInput = screen.getByRole('spinbutton', { name: /End angle/ });
    expect(endAngleInput).toBeInTheDocument();
    await userEvent.clear(endAngleInput);
    await userEvent.type(endAngleInput, '-180');

    expect(onChange).toHaveBeenCalled();
    expect(endAngleValue).toBe(-180);
  });

  it('empty start angle resets to undefined', async () => {
    let startAngleValue: number | undefined = 90;
    const onChange = vi.fn((e) => {
      startAngleValue = e.ring?.startAngle;
    });
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
        ring: { startAngle: 90 },
      },
      onChange,
    );

    const startAngleInput = screen.getByRole('spinbutton', { name: /Start angle/ });
    await userEvent.clear(startAngleInput);

    expect(onChange).toHaveBeenCalled();
    expect(startAngleValue).toBeUndefined();
  });

  it('empty end angle resets to undefined', async () => {
    let endAngleValue: number | undefined = -270;
    const onChange = vi.fn((e) => {
      endAngleValue = e.ring?.endAngle;
    });
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
        ring: { endAngle: -270 },
      },
      onChange,
    );

    const endAngleInput = screen.getByRole('spinbutton', { name: /End angle/ });
    await userEvent.clear(endAngleInput);

    expect(onChange).toHaveBeenCalled();
    expect(endAngleValue).toBeUndefined();
  });

  it('thickness can be modified and cleared', async () => {
    let thicknessValue: number | undefined = undefined;
    const onChange = vi.fn((e) => {
      thicknessValue = e.ring?.thickness;
    });
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
      },
      onChange,
    );

    const thicknessInput = screen.getByRole('spinbutton', { name: /Thickness/ });
    expect(thicknessInput).toBeInTheDocument();
    expect(screen.getByText('px')).toBeInTheDocument();
    await userEvent.type(thicknessInput, '14');

    expect(onChange).toHaveBeenCalled();
    expect(thicknessValue).toBe(14);

    await userEvent.clear(thicknessInput);
    expect(thicknessValue).toBeUndefined();
  });

  it('round cap switch defaults to true and can be toggled', async () => {
    const onChange = vi.fn();
    renderGaugeChartOptionsEditorSettings(
      {
        calculation: 'last-number',
        format: { unit: 'decimal' },
        mode: 'ring',
      },
      onChange,
    );

    const roundCapSwitch = screen.getByRole('checkbox', { name: 'Round cap' });
    expect(roundCapSwitch).toBeChecked();
    await userEvent.click(roundCapSwitch);

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        ring: expect.objectContaining({
          roundCap: false,
        }),
      }),
    );
  });

  it('shows validation error when resolved start and end angles are equal', () => {
    renderGaugeChartOptionsEditorSettings({
      calculation: 'last-number',
      format: { unit: 'decimal' },
      mode: 'ring',
      ring: { endAngle: 90 },
    });

    const startAngleInput = screen.getByRole('spinbutton', { name: /Start angle/ });
    const endAngleInput = screen.getByRole('spinbutton', { name: /End angle/ });
    expect(startAngleInput).toBeInvalid();
    expect(endAngleInput).toBeInvalid();
    expect(screen.getAllByText('Start and end angles must differ')).toHaveLength(2);
  });
});
