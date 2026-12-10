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

import { MenuItem } from '@mui/material';
import type { ReactElement } from 'react';
import { useCallback } from 'react';

import type { CanvasSpec, GraphLayoutKind } from '../../model';
import { SelectField } from '../shared/SelectField';

type GraphLayoutSettingsProps = {
  value: CanvasSpec;
  onChange: (next: CanvasSpec) => void;
  /** Whether the graph is generated from queries; decides what an unset layout means. */
  isGenerated: boolean;
};

const UNSET = 'default';

/**
 * Chooses how nodes are positioned. Leaving it unset keeps the default for the kind of graph (force
 * for generated graphs, authored positions for manual ones) and writes nothing to the spec, so
 * existing dashboards are untouched.
 */
export function GraphLayoutSettings({ value, onChange, isGenerated }: GraphLayoutSettingsProps): ReactElement {
  const onKindChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>): void => {
      if (e.target.value === UNSET) {
        const { layout: _removed, ...rest } = value;
        onChange(rest);
        return;
      }
      onChange({ ...value, layout: { kind: e.target.value as GraphLayoutKind } });
    },
    [value, onChange],
  );

  return (
    <SelectField label="Layout" value={value.layout?.kind ?? UNSET} onChange={onKindChange}>
      <MenuItem value={UNSET}>{isGenerated ? 'Default (force)' : 'None (authored positions)'}</MenuItem>
      <MenuItem value="force">Force</MenuItem>
      <MenuItem value="top-down">Top down</MenuItem>
      <MenuItem value="left-right">Left to right</MenuItem>
    </SelectField>
  );
}
