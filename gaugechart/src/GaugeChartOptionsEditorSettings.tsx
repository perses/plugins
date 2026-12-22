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

import { InputAdornment, MenuItem, Select, Switch, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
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

type RingOptions = NonNullable<GaugeChartOptions['ring']>;
type GaugeOptionsChange = GaugeChartOptionsEditorProps['onChange'];
type ArcPresetId = 'full' | 'top' | 'bottom' | 'left' | 'right' | 'leftQuarter' | 'gauge' | 'custom';

const ARC_PRESETS: ReadonlyArray<{
  id: Exclude<ArcPresetId, 'custom'>;
  label: string;
  startAngle: number;
  endAngle: number;
}> = [
  { id: 'full', label: 'Full circle', startAngle: 90, endAngle: -270 },
  { id: 'top', label: 'Top semicircle', startAngle: 180, endAngle: 0 },
  { id: 'bottom', label: 'Bottom semicircle', startAngle: 0, endAngle: -180 },
  { id: 'left', label: 'Left semicircle', startAngle: -90, endAngle: -270 },
  { id: 'right', label: 'Right semicircle', startAngle: 90, endAngle: -90 },
  { id: 'leftQuarter', label: 'Left quarter circle', startAngle: -180, endAngle: -270 },
  { id: 'gauge', label: '270° gauge', startAngle: 225, endAngle: -45 },
];

function getArcPreset(startAngle: number | undefined, endAngle: number | undefined): ArcPresetId {
  const resolvedStartAngle = startAngle ?? DEFAULT_RING_START_ANGLE;
  const resolvedEndAngle = endAngle ?? DEFAULT_RING_END_ANGLE;
  return (
    ARC_PRESETS.find((preset) => preset.startAngle === resolvedStartAngle && preset.endAngle === resolvedEndAngle)
      ?.id ?? 'custom'
  );
}

function updateRingOptions(
  value: GaugeChartOptions,
  onChange: GaugeOptionsChange,
  update: (ring: RingOptions) => void,
): void {
  onChange(
    produce(value, (draft) => {
      draft.ring ??= {};
      update(draft.ring);
    }),
  );
}

function RingOptionsEditorSettings({
  value,
  onChange,
}: Pick<GaugeChartOptionsEditorProps, 'value' | 'onChange'>): ReactElement {
  const resolvedStartAngle = value.ring?.startAngle ?? DEFAULT_RING_START_ANGLE;
  const resolvedEndAngle = value.ring?.endAngle ?? DEFAULT_RING_END_ANGLE;
  const hasEqualAngles = resolvedStartAngle === resolvedEndAngle;
  const angleErrorText = hasEqualAngles ? 'Start and end angles must differ' : undefined;
  const arcPreset = getArcPreset(value.ring?.startAngle, value.ring?.endAngle);

  const handleNumberChange = (key: 'startAngle' | 'endAngle', inputValue: string): void => {
    updateRingOptions(value, onChange, (ring) => {
      ring[key] = inputValue ? Number(inputValue) : undefined;
    });
  };

  return (
    <>
      <OptionsEditorControl
        label="Ring layout"
        control={
          <ToggleButtonGroup
            exclusive
            size="small"
            value={value.ring?.layout ?? 'stack'}
            onChange={(_, layout) =>
              layout &&
              updateRingOptions(value, onChange, (ring) => {
                ring.layout = layout as RingOptions['layout'];
              })
            }
          >
            <ToggleButton value="stack">Stack</ToggleButton>
            <ToggleButton value="concentric">Concentric</ToggleButton>
          </ToggleButtonGroup>
        }
      />
      <OptionsEditorControl
        label="Show threshold ring"
        control={
          <Switch
            onChange={(_, showThresholds) =>
              updateRingOptions(value, onChange, (ring) => {
                ring.showThresholds = showThresholds;
              })
            }
            checked={value.ring?.showThresholds ?? false}
          />
        }
      />
      <OptionsEditorControl
        label="Arc preset"
        control={
          <Select<ArcPresetId>
            size="small"
            inputProps={{ 'aria-label': 'Arc preset' }}
            value={arcPreset}
            onChange={(event) => {
              const preset = ARC_PRESETS.find((item) => item.id === event.target.value);
              if (!preset) return;
              updateRingOptions(value, onChange, (ring) => {
                ring.startAngle = preset.startAngle;
                ring.endAngle = preset.endAngle;
              });
            }}
          >
            <MenuItem value="custom">Custom</MenuItem>
            {ARC_PRESETS.map((preset) => (
              <MenuItem key={preset.id} value={preset.id}>
                {preset.label}
              </MenuItem>
            ))}
          </Select>
        }
      />
      <OptionsEditorControl
        label="Start angle"
        control={
          <TextField
            type="number"
            slotProps={{
              input: { endAdornment: <InputAdornment position="end">°</InputAdornment> },
            }}
            value={value.ring?.startAngle ?? ''}
            onChange={(event) => handleNumberChange('startAngle', event.target.value)}
            placeholder={DEFAULT_RING_START_ANGLE.toString()}
            error={hasEqualAngles}
            helperText={angleErrorText ?? '90° top · 0° right · -90° bottom · 180° left'}
          />
        }
      />
      <OptionsEditorControl
        label="End angle"
        control={
          <TextField
            type="number"
            slotProps={{
              input: { endAdornment: <InputAdornment position="end">°</InputAdornment> },
            }}
            value={value.ring?.endAngle ?? ''}
            onChange={(event) => handleNumberChange('endAngle', event.target.value)}
            placeholder={DEFAULT_RING_END_ANGLE.toString()}
            error={hasEqualAngles}
            helperText={angleErrorText ?? 'Choose where the arc sweep ends'}
          />
        }
      />
      <OptionsEditorControl
        label="Thickness"
        control={
          <TextField
            type="number"
            slotProps={{
              htmlInput: { min: 1 },
              input: { endAdornment: <InputAdornment position="end">px</InputAdornment> },
            }}
            value={value.ring?.thickness ?? ''}
            onChange={(event) => {
              const parsed = event.target.value ? Number(event.target.value) : undefined;
              updateRingOptions(value, onChange, (ring) => {
                ring.thickness = parsed !== undefined && parsed > 0 ? parsed : undefined;
              });
            }}
            placeholder="Auto"
          />
        }
      />
      <OptionsEditorControl
        label="Round cap"
        control={
          <Switch
            onChange={() =>
              updateRingOptions(value, onChange, (ring) => {
                ring.roundCap = !(value.ring?.roundCap ?? true);
              })
            }
            checked={value.ring?.roundCap ?? true}
          />
        }
      />
    </>
  );
}

export function GaugeChartOptionsEditorSettings(props: GaugeChartOptionsEditorProps): ReactElement {
  const { onChange, value } = props;
  const showLegend = value?.legend?.show ?? true;
  const mode = value.mode ?? 'classic';
  const format = merge({}, DEFAULT_FORMAT, value.format);
  let maxPlaceholder = 'Enter value';
  if (format.unit === 'percent') {
    maxPlaceholder = DEFAULT_MAX_PERCENT.toString();
  } else if (format.unit === 'percent-decimal') {
    maxPlaceholder = DEFAULT_MAX_PERCENT_DECIMAL.toString();
  }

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

  const handleThresholdsChange = (thresholds: ThresholdOptions): void => {
    onChange(
      produce(value, (draft: GaugeChartOptions) => {
        draft.thresholds = thresholds;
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
                onChange={(_, newMode) =>
                  newMode &&
                  onChange(
                    produce(value, (draft: GaugeChartOptions) => {
                      draft.mode = newMode as GaugeChartOptions['mode'];
                    }),
                  )
                }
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
                onChange={(event) => {
                  const max = event.target.value ? Number(event.target.value) : undefined;
                  onChange(
                    produce(value, (draft: GaugeChartOptions) => {
                      draft.max = max;
                    }),
                  );
                }}
                placeholder={maxPlaceholder}
              />
            }
          />
        </OptionsEditorGroup>
      </OptionsEditorColumn>
      {mode === 'ring' && (
        <OptionsEditorColumn>
          <OptionsEditorGroup title="Ring">
            <RingOptionsEditorSettings value={value} onChange={onChange} />
          </OptionsEditorGroup>
        </OptionsEditorColumn>
      )}
      <OptionsEditorColumn>
        <ThresholdsEditor thresholds={value.thresholds} onChange={handleThresholdsChange} />
        <OptionsEditorControl
          label="Show legend"
          control={
            <Switch
              onChange={() =>
                onChange(
                  produce(value, (draft: GaugeChartOptions) => {
                    draft.legend = { ...draft.legend, show: !showLegend };
                  }),
                )
              }
              checked={showLegend}
            />
          }
        />
      </OptionsEditorColumn>
    </OptionsEditorGrid>
  );
}
