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

import { Switch, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
import type { FormatControlsProps, ThresholdOptions } from '@perses-dev/components';
import {
  FormatControls,
  OptionsEditorColumn,
  OptionsEditorControl,
  OptionsEditorGrid,
  OptionsEditorGroup,
  ThresholdsEditor,
} from '@perses-dev/components';
import type { CalculationSelectorProps } from '@perses-dev/plugin-system';
import { CalculationSelector } from '@perses-dev/plugin-system';
import { produce } from 'immer';
import merge from 'lodash/merge';
import type { ReactElement } from 'react';

import type { GaugeChartOptions, GaugeChartOptionsEditorProps } from './gauge-chart-model';
import {
  DEFAULT_FORMAT,
  DEFAULT_MAX_PERCENT,
  DEFAULT_MAX_PERCENT_DECIMAL,
  DEFAULT_RING_END_ANGLE,
  DEFAULT_RING_START_ANGLE,
} from './gauge-chart-model';

export function GaugeChartOptionsEditorSettings(props: GaugeChartOptionsEditorProps): ReactElement {
  const { onChange, value } = props;
  /* If legend setting doesn't exist (because it is optional), the legend should show by default
     This is for the records before the legend option was added
  */
  const showLegend = value?.legend?.show ?? true;
  const mode = value.mode ?? 'classic';
  const resolvedStartAngle = value.ring?.startAngle ?? DEFAULT_RING_START_ANGLE;
  const resolvedEndAngle = value.ring?.endAngle ?? DEFAULT_RING_END_ANGLE;
  const hasEqualAngles = resolvedStartAngle === resolvedEndAngle;
  const angleErrorText = hasEqualAngles ? 'Start and end angles must differ' : undefined;

  const handleCalculationChange: CalculationSelectorProps['onChange'] = (newCalculation) => {
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        draft.calculation = newCalculation;
      }),
    );
  };

  const handleUnitChange: FormatControlsProps['onChange'] = (newFormat) => {
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        draft.format = newFormat;
      }),
    );
  };

  // ensures decimalPlaces defaults to correct value
  const format = merge({}, DEFAULT_FORMAT, value.format);

  // max only needs to be set explicitly for units other than percent and percent-decimal
  let maxPlaceholder = 'Enter value';
  if (format.unit === 'percent') {
    maxPlaceholder = DEFAULT_MAX_PERCENT.toString();
  } else if (format.unit === 'percent-decimal') {
    maxPlaceholder = DEFAULT_MAX_PERCENT_DECIMAL.toString();
  }

  const handleThresholdsChange = (thresholds: ThresholdOptions): void => {
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        draft.thresholds = thresholds;
      }),
    );
  };

  const handleModeChange = (newMode: 'classic' | 'ring'): void => {
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        draft.mode = newMode;
      }),
    );
  };

  const handleRingLayoutChange = (newLayout: 'stack' | 'concentric'): void => {
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        if (!draft.ring) {
          draft.ring = {};
        }
        draft.ring.layout = newLayout;
      }),
    );
  };

  const handleShowThresholdsChange = (_: unknown, checked: boolean): void => {
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        if (!draft.ring) {
          draft.ring = {};
        }
        draft.ring.showThresholds = checked;
      }),
    );
  };

  const handleStartAngleChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const newValue = e.target.value ? Number(e.target.value) : undefined;
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        if (!draft.ring) {
          draft.ring = {};
        }
        draft.ring.startAngle = newValue;
      }),
    );
  };

  const handleEndAngleChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const newValue = e.target.value ? Number(e.target.value) : undefined;
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        if (!draft.ring) {
          draft.ring = {};
        }
        draft.ring.endAngle = newValue;
      }),
    );
  };

  const handleThicknessChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const parsed = e.target.value ? Number(e.target.value) : undefined;
    const newValue = parsed !== undefined && parsed > 0 ? parsed : undefined;
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        if (!draft.ring) {
          draft.ring = {};
        }
        draft.ring.thickness = newValue;
      }),
    );
  };

  const handleRoundCapChange = (): void => {
    const current = value.ring?.roundCap ?? true;
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        if (!draft.ring) {
          draft.ring = {};
        }
        draft.ring.roundCap = !current;
      }),
    );
  };

  return (
    <OptionsEditorGrid>
      <OptionsEditorColumn>
        <OptionsEditorGroup title="Misc">
          <OptionsEditorControl
            label="Mode"
            control={
              <ToggleButtonGroup
                exclusive
                size="small"
                value={mode}
                onChange={(_, v) => v && handleModeChange(v as 'classic' | 'ring')}
              >
                <ToggleButton value="classic">Classic</ToggleButton>
                <ToggleButton value="ring">Ring</ToggleButton>
              </ToggleButtonGroup>
            }
          />
          <FormatControls value={format} onChange={handleUnitChange} />
          <CalculationSelector value={value.calculation} onChange={handleCalculationChange} />
          <OptionsEditorControl
            label="Max"
            control={
              <TextField
                type="number"
                value={value.max ?? ''}
                onChange={(e) => {
                  // ensure empty value resets to undef to allow chart to calculate max
                  const newValue = e.target.value ? Number(e.target.value) : undefined;
                  onChange(
                    produce(value, (draft: GaugeChartOptions) => {
                      draft.max = newValue;
                    }),
                  );
                }}
                placeholder={maxPlaceholder}
              />
            }
          />
          {mode === 'ring' && (
            <>
              <OptionsEditorControl
                label="Ring layout"
                control={
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={value.ring?.layout ?? 'stack'}
                    onChange={(_, v) => v && handleRingLayoutChange(v as 'stack' | 'concentric')}
                  >
                    <ToggleButton value="stack">Stack</ToggleButton>
                    <ToggleButton value="concentric">Concentric</ToggleButton>
                  </ToggleButtonGroup>
                }
              />
              <OptionsEditorControl
                label="Show threshold ring"
                control={<Switch onChange={handleShowThresholdsChange} checked={value.ring?.showThresholds ?? false} />}
              />
              <OptionsEditorControl
                label="Start angle"
                control={
                  <TextField
                    type="number"
                    value={value.ring?.startAngle ?? ''}
                    onChange={handleStartAngleChange}
                    placeholder={DEFAULT_RING_START_ANGLE.toString()}
                    error={hasEqualAngles}
                    helperText={angleErrorText}
                  />
                }
              />
              <OptionsEditorControl
                label="End angle"
                control={
                  <TextField
                    type="number"
                    value={value.ring?.endAngle ?? ''}
                    onChange={handleEndAngleChange}
                    placeholder={DEFAULT_RING_END_ANGLE.toString()}
                    error={hasEqualAngles}
                    helperText={angleErrorText}
                  />
                }
              />
              <OptionsEditorControl
                label="Thickness"
                control={
                  <TextField
                    type="number"
                    slotProps={{ htmlInput: { min: 1 } }}
                    value={value.ring?.thickness ?? ''}
                    onChange={handleThicknessChange}
                    placeholder="Auto"
                  />
                }
              />
              <OptionsEditorControl
                label="Round cap"
                control={<Switch onChange={handleRoundCapChange} checked={value.ring?.roundCap ?? true} />}
              />
            </>
          )}
        </OptionsEditorGroup>
      </OptionsEditorColumn>
      <OptionsEditorColumn>
        <ThresholdsEditor thresholds={value.thresholds} onChange={handleThresholdsChange} />
        <OptionsEditorControl
          label="Show legend"
          control={
            <Switch
              onChange={(): void => {
                onChange(
                  produce(value, (draft: GaugeChartOptions) => {
                    draft.legend = { ...draft.legend, show: !showLegend };
                  }),
                );
              }}
              checked={showLegend}
            />
          }
        />
      </OptionsEditorColumn>
    </OptionsEditorGrid>
  );
}
