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

import {
  Autocomplete,
  Box,
  FormControl,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  TextField,
} from '@mui/material';
import type { ReactElement } from 'react';
import { useId, useState } from 'react';

export interface ResourceScope {
  subscriptions?: string[];
  managementGroups?: string[];
}

type ScopeField = keyof ResourceScope;
type ScopeMode = ScopeField | 'none';

export interface ResourceScopeEditorProps extends ResourceScope {
  onChange: (scope: ResourceScope) => void;
}

function getSpecMode({ subscriptions, managementGroups }: ResourceScope): ScopeField | undefined {
  // Subscriptions is preferred if both happen to be set.
  // This also has the benefit of wiping out the erroneously configured managementGroups on next commit.
  if (subscriptions?.length) return 'subscriptions';
  if (managementGroups?.length) return 'managementGroups';
  return undefined;
}

interface ScopeAutocompleteProps {
  label: string;
  placeholder: string;
  helperText: string;
  value: string[];
  onChange: (value: string[]) => void;
}

function ScopeAutocomplete({ label, placeholder, helperText, value, onChange }: ScopeAutocompleteProps): ReactElement {
  return (
    <Autocomplete
      multiple
      freeSolo
      disableCloseOnSelect
      options={[]}
      value={value}
      onChange={(event, newValue): void => onChange(newValue)}
      renderInput={(params) => (
        <TextField {...params} label={label} size="small" placeholder={placeholder} helperText={helperText} />
      )}
    />
  );
}

/**
 * Editor component to restrict query scope to a list of subscriptions, management groups, or no restriction.
 * Since subscriptions and management groups are mutually exclusive, only one (or no value) is committed to the
 * spec at a time, even though locally the editor can store values for both.
 */
export function ResourceScopeEditor(props: ResourceScopeEditorProps): ReactElement {
  const { subscriptions, managementGroups, onChange } = props;
  const labelId = useId();
  const [mode, setMode] = useState<ScopeMode>(getSpecMode({ subscriptions, managementGroups }) ?? 'none');
  const [localSubscriptions, setLocalSubscriptions] = useState(subscriptions ?? []);
  const [localManagementGroups, setLocalManagementGroups] = useState(managementGroups ?? []);
  const [prevScope, setPrevScope] = useState({ subscriptions, managementGroups });
  // Update local state in case anything has changed.
  if (subscriptions !== prevScope.subscriptions || managementGroups !== prevScope.managementGroups) {
    setPrevScope({ subscriptions, managementGroups });
    if (subscriptions?.length) setLocalSubscriptions(subscriptions);
    if (managementGroups?.length) setLocalManagementGroups(managementGroups);
    const specMode = getSpecMode({ subscriptions, managementGroups });
    if (specMode) setMode(specMode);
  }

  const commitScope = (scopeMode: ScopeMode, newSubscriptions: string[], newManagementGroups: string[]): void => {
    onChange({
      subscriptions: scopeMode === 'subscriptions' && newSubscriptions.length > 0 ? newSubscriptions : undefined,
      managementGroups:
        scopeMode === 'managementGroups' && newManagementGroups.length > 0 ? newManagementGroups : undefined,
    });
  };

  const handleModeChange = (newMode: ScopeMode): void => {
    setMode(newMode);
    const localHasValue =
      (newMode === 'subscriptions' && localSubscriptions.length > 0) ||
      (newMode === 'managementGroups' && localManagementGroups.length > 0);
    const specHasValue = subscriptions !== undefined || managementGroups !== undefined;
    if (localHasValue || specHasValue) {
      commitScope(newMode, localSubscriptions, localManagementGroups);
    }
  };

  return (
    <Stack spacing={1}>
      <FormControl>
        <FormLabel id={labelId}>Restrict scope by</FormLabel>
        <RadioGroup
          row
          aria-labelledby={labelId}
          value={mode}
          onChange={(event) => handleModeChange(event.target.value as ScopeMode)}
        >
          <FormControlLabel value="none" control={<Radio size="small" />} label="None" />
          <FormControlLabel value="subscriptions" control={<Radio size="small" />} label="Subscriptions" />
          <FormControlLabel value="managementGroups" control={<Radio size="small" />} label="Management Groups" />
        </RadioGroup>
      </FormControl>
      <Box hidden={mode !== 'subscriptions'}>
        <ScopeAutocomplete
          label="Subscriptions"
          placeholder="e.g. ${variable:csv} OR 00000000-0000-0000-0000-000000000000"
          helperText="Limit query to subscription ID list"
          value={localSubscriptions}
          onChange={(newValue) => {
            setLocalSubscriptions(newValue);
            commitScope('subscriptions', newValue, localManagementGroups);
          }}
        />
      </Box>
      <Box hidden={mode !== 'managementGroups'}>
        <ScopeAutocomplete
          label="Management Groups"
          placeholder="e.g. ${variable:csv} OR my-management-group"
          helperText="Limit query to management group ID list"
          value={localManagementGroups}
          onChange={(newValue) => {
            setLocalManagementGroups(newValue);
            commitScope('managementGroups', localSubscriptions, newValue);
          }}
        />
      </Box>
    </Stack>
  );
}
