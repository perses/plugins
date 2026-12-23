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
  Typography,
} from '@mui/material';
import type { ReactElement } from 'react';
import { useId, useState } from 'react';

export interface ResourceScope {
  subscriptions?: string[];
  managementGroups?: string[];
}

export interface ResourceScopeEditorProps {
  onChange: (scopes: ResourceScope) => void;
  scopes: ResourceScope;
  isReadonly?: boolean;
}

type ScopeMode = keyof ResourceScope | 'none';

function getScopeMode(scopes: ResourceScope): ScopeMode {
  // Subscriptions is preferred if both happen to be set.
  // This also has the benefit of wiping out the erroneously configured managementGroups on next commit.
  if (scopes.subscriptions?.length) return 'subscriptions';
  if (scopes.managementGroups?.length) return 'managementGroups';
  return 'none';
}

function getScopeDisplayName(mode: ScopeMode): string {
  switch (mode) {
    case 'subscriptions':
      return 'Subscriptions';
    case 'managementGroups':
      return 'Management Groups';
    case 'none':
      return 'None';
  }
}

interface ScopeAutocompleteProps {
  label: string;
  placeholder: string;
  helperText: string;
  value: string[];
  onChange: (value: string[]) => void;
  isReadonly?: boolean;
}

function ScopeAutocomplete(props: ScopeAutocompleteProps): ReactElement {
  const { label, placeholder, helperText, value, onChange, isReadonly } = props;
  return (
    <Autocomplete
      multiple
      freeSolo
      autoSelect
      disableCloseOnSelect
      options={[]}
      value={value}
      onChange={(event, newValue): void => onChange(newValue)}
      readOnly={isReadonly}
      renderInput={(params) => (
        <TextField {...params} label={label} size="small" placeholder={placeholder} helperText={helperText} />
      )}
    />
  );
}

/**
 * Editor component to restrict query scope to a list of subscriptions, management groups, or no restriction.
 * Since subscriptions and management groups are mutually exclusive, only one (or no value) is committed to the
 * spec at a time.
 */
export function ResourceScopeEditor(props: ResourceScopeEditorProps): ReactElement {
  const { scopes, onChange, isReadonly } = props;
  const labelId = useId();
  const [prevSubscriptions, setPrevSubscriptions] = useState(scopes.subscriptions);
  const [prevManagementGroups, setPrevManagementGroups] = useState(scopes.managementGroups);
  // What the UI is currently showing for scope.
  const specScope = getScopeMode(scopes);
  const [localScopeViewMode, setLocalScopeViewMode] = useState(specScope);
  // What the UI is expecting the spec's scope to be on next render.
  const [localExpectedScope, setLocalExpectedScope] = useState(specScope);

  const isSubscriptionsUpdated = scopes.subscriptions !== prevSubscriptions;
  const isManagementGroupsUpdated = scopes.managementGroups !== prevManagementGroups;
  const isSubscriptionsEmpty = !scopes.subscriptions?.length;
  const isManagementGroupsEmpty = !scopes.managementGroups?.length;

  const setScope = (newMode: ScopeMode): void => {
    setLocalScopeViewMode(newMode);
    setLocalExpectedScope(newMode);
  };

  if (isSubscriptionsUpdated || isManagementGroupsUpdated) {
    if (isSubscriptionsEmpty && isManagementGroupsEmpty) {
      // Something updated externally (not expected scope) and all fields are empty
      if (localExpectedScope !== 'none') {
        setScope('none');
      }
      // Otherwise, the switch to 'none' is expected. In this case either the view has already
      // switched to 'none' (due to a radio button selection) or the user just removed the last
      // chip from the subscriptions or managementGroups lists and should remain on that view.
    } else if (!isSubscriptionsEmpty) {
      // Something updated and there is subscription data
      // Even if managementGroups updates, subscriptions takes priority
      setScope('subscriptions');
    } else if (!isManagementGroupsEmpty) {
      // Something updated and there is management group data
      setScope('managementGroups');
    }
  }

  if (isSubscriptionsUpdated) {
    setPrevSubscriptions(scopes.subscriptions);
  }
  if (isManagementGroupsUpdated) {
    setPrevManagementGroups(scopes.managementGroups);
  }

  const commitScope = (scope: ResourceScope): void => {
    // Convert empty to undefined (allows switching back to None) and also ensures undefined scopes are
    // *explicitly* undefined so they override any previous values in the spec.
    const newScopes = {
      subscriptions: scope.subscriptions?.length ? scope.subscriptions : undefined,
      managementGroups: scope.managementGroups?.length ? scope.managementGroups : undefined,
    };
    setLocalExpectedScope(getScopeMode(newScopes));
    onChange(newScopes);
  };

  const handleModeChange = (newMode: ScopeMode): void => {
    setScope(newMode);
    if (newMode === 'none') {
      // Since 'none' does not have any additional element where the user can confirm their choice/input,
      // it must commit immediately, wiping out the other two options.
      commitScope({});
    }
    // Everything else can stay as is since they are both committed to and read from the spec directly.
  };

  return (
    <Stack spacing={1}>
      <FormControl>
        <FormLabel id={labelId}>Restrict scope by</FormLabel>
        <RadioGroup
          row
          aria-labelledby={labelId}
          value={localScopeViewMode}
          onChange={(event) => handleModeChange(event.target.value as ScopeMode)}
        >
          <FormControlLabel value="none" control={<Radio size="small" />} label="None" disabled={isReadonly} />
          <FormControlLabel
            value="subscriptions"
            control={<Radio size="small" />}
            label="Subscriptions"
            disabled={isReadonly}
          />
          <FormControlLabel
            value="managementGroups"
            control={<Radio size="small" />}
            label="Management Groups"
            disabled={isReadonly}
          />
        </RadioGroup>
        {localScopeViewMode !== specScope && (
          <Typography variant="caption" color="text.secondary">
            Currently configured for scope: {getScopeDisplayName(specScope)}
          </Typography>
        )}
      </FormControl>
      <Box hidden={localScopeViewMode !== 'subscriptions'}>
        <ScopeAutocomplete
          label="Subscriptions"
          placeholder="e.g. ${variable:csv} OR 00000000-0000-0000-0000-000000000000"
          helperText="Limit query to subscription ID list"
          value={scopes.subscriptions ?? []}
          isReadonly={isReadonly}
          onChange={(newValue) => {
            commitScope({ subscriptions: newValue });
          }}
        />
      </Box>
      <Box hidden={localScopeViewMode !== 'managementGroups'}>
        <ScopeAutocomplete
          label="Management Groups"
          placeholder="e.g. ${variable:csv} OR my-management-group"
          helperText="Limit query to management group ID list"
          value={scopes.managementGroups ?? []}
          isReadonly={isReadonly}
          onChange={(newValue) => {
            commitScope({ managementGroups: newValue });
          }}
        />
      </Box>
    </Stack>
  );
}
