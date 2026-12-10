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

import type { SwitchProps } from '@mui/material';
import { Switch } from '@mui/material';
import type { FormatControlsProps } from '@perses-dev/components';
import {
  FormatControls,
  OptionsEditorColumn,
  OptionsEditorControl,
  OptionsEditorGrid,
  OptionsEditorGroup,
} from '@perses-dev/components';
import type { ReactElement } from 'react';

import type { TimeSeriesTableSettingsEditorProps } from '../model';
import { DEFAULT_FORMAT } from '../model';

export function TimeSeriesTableSettingsEditor({ value, onChange }: TimeSeriesTableSettingsEditorProps): ReactElement {
  const handleFormatValuesChange: SwitchProps['onChange'] = (_: unknown, checked: boolean) => {
    // Without format, the values are displayed as returned by the query.
    onChange({ ...value, format: checked ? DEFAULT_FORMAT : undefined });
  };

  const handleFormatChange: FormatControlsProps['onChange'] = (format) => {
    onChange({ ...value, format: format });
  };

  return (
    <OptionsEditorGrid>
      <OptionsEditorColumn>
        <OptionsEditorGroup title="Values">
          <OptionsEditorControl
            label="Format values"
            control={<Switch checked={value.format !== undefined} onChange={handleFormatValuesChange} />}
          />
          {value.format !== undefined && <FormatControls value={value.format} onChange={handleFormatChange} />}
        </OptionsEditorGroup>
      </OptionsEditorColumn>
    </OptionsEditorGrid>
  );
}
