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

import { MenuItem, TextField } from '@mui/material';
import type { ChangeEvent, ReactElement } from 'react';

import type { QuerySettingsOptions } from '../time-series-chart-model';

interface ColorModeSelectProps {
  value: QuerySettingsOptions['colorMode'];
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
}

export function ColorModeSelect({ value, onChange }: ColorModeSelectProps): ReactElement {
  return (
    <TextField select value={value} onChange={onChange} size="small" sx={{ flexGrow: 1 }}>
      <MenuItem value="fixed">Fixed</MenuItem>
      <MenuItem value="fixed-single">Fixed (single series)</MenuItem>
      <MenuItem value="series">Per series</MenuItem>
    </TextField>
  );
}
