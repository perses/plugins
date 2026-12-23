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

import { Stack, TextField } from '@mui/material';
import type { DatasourceSelectProps, OptionsEditorProps } from '@perses-dev/plugin-system';
import { DatasourceSelect } from '@perses-dev/plugin-system';
import type { ReactElement } from 'react';
import { useState } from 'react';

import { ResourceScopeEditor } from '../../components';
import {
  isAzureResourceManagerDatasourceSelector,
  isDefaultAzureResourceManagerDatasourceSelector,
} from '../../datasources';
import type { AzureResourceGraphKqlVariableSpec } from './azure-resource-graph-kql-variable-types';
import { DATASOURCE_KIND, DEFAULT_DATASOURCE, DEFAULT_VALUE_COLUMN_NAME } from './constants';

type AzureResourceGraphKqlVariableEditorProps = OptionsEditorProps<AzureResourceGraphKqlVariableSpec>;

type RequiredStringField = 'kqlQuery' | 'valueColumnName';
type OptionalStringField = 'labelColumnName';

interface LocalFieldState extends Record<RequiredStringField | OptionalStringField, string> {}
function toLocalFieldState(spec: AzureResourceGraphKqlVariableSpec): LocalFieldState {
  return {
    kqlQuery: spec.kqlQuery,
    labelColumnName: spec.labelColumnName ?? '',
    valueColumnName: spec.valueColumnName,
  };
}

export function AzureResourceGraphKqlVariableEditor(props: AzureResourceGraphKqlVariableEditorProps): ReactElement {
  const { onChange, value, isReadonly } = props;
  const { datasource } = value;
  const selectedDatasource = datasource ?? DEFAULT_DATASOURCE;
  const [prevValue, setPrevValue] = useState(value);
  const [localFields, setLocalFields] = useState(() => toLocalFieldState(value));
  if (value !== prevValue) {
    setPrevValue(value);
    setLocalFields(toLocalFieldState(value));
  }

  const handleDatasourceChange: DatasourceSelectProps['onChange'] = (newDatasourceSelection) => {
    if (isAzureResourceManagerDatasourceSelector(newDatasourceSelection)) {
      onChange({
        ...value,
        datasource: isDefaultAzureResourceManagerDatasourceSelector(newDatasourceSelection)
          ? undefined
          : newDatasourceSelection,
      });
      return;
    }

    throw new Error('Got unexpected non AzureResourceManager datasource selection');
  };

  const handleFieldChange =
    (field: keyof LocalFieldState) =>
    (event: React.ChangeEvent<HTMLInputElement>): void => {
      setLocalFields((prevLocalFields) => ({ ...prevLocalFields, [field]: event.target.value }));
    };

  const commitRequiredStringField = (field: RequiredStringField) => (): void => {
    const newValue = localFields[field].trim();
    if (newValue !== value[field]) {
      onChange({ ...value, [field]: newValue });
    }

    // Since the committed value may differ to the input, update the local copy as well.
    setLocalFields((prevLocalFields) => ({ ...prevLocalFields, [field]: newValue }));
  };

  const commitOptionalStringField = (field: OptionalStringField) => (): void => {
    const newValue = localFields[field].trim() || undefined;
    if (newValue !== value[field]) {
      onChange({ ...value, [field]: newValue });
    }

    // Since the committed value may differ to the input, update the local copy as well.
    setLocalFields((prevLocalFields) => ({ ...prevLocalFields, [field]: newValue ?? '' }));
  };

  return (
    <Stack spacing={2}>
      <DatasourceSelect
        datasourcePluginKind={DATASOURCE_KIND}
        value={selectedDatasource}
        onChange={handleDatasourceChange}
        label="Azure Resource Manager Datasource"
        notched
        readOnly={isReadonly}
      />
      <TextField
        fullWidth
        required
        label="KQL Query"
        placeholder="Resources | project value = id, label = name"
        multiline
        minRows={4}
        onChange={handleFieldChange('kqlQuery')}
        onBlur={commitRequiredStringField('kqlQuery')}
        value={localFields.kqlQuery}
        slotProps={{
          inputLabel: { shrink: isReadonly ? true : undefined },
          input: { readOnly: isReadonly },
        }}
      />
      <ResourceScopeEditor
        scopes={{ subscriptions: value.subscriptions, managementGroups: value.managementGroups }}
        onChange={(newScopes) => onChange({ ...value, ...newScopes })}
        isReadonly={isReadonly}
      />
      <TextField
        fullWidth
        required
        size="small"
        label="Value Column Name"
        placeholder={DEFAULT_VALUE_COLUMN_NAME}
        onChange={handleFieldChange('valueColumnName')}
        onBlur={commitRequiredStringField('valueColumnName')}
        value={localFields.valueColumnName}
        helperText="The column from the KQL query to use for the variable's values."
        slotProps={{
          inputLabel: { shrink: isReadonly ? true : undefined },
          input: { readOnly: isReadonly },
        }}
      />
      <TextField
        fullWidth
        size="small"
        label="Label Column Name"
        onChange={handleFieldChange('labelColumnName')}
        onBlur={commitOptionalStringField('labelColumnName')}
        value={localFields.labelColumnName}
        helperText="Optional - The column from the KQL query to use for the variable's labels. Defaults to the value column name."
        slotProps={{
          inputLabel: { shrink: isReadonly ? true : undefined },
          input: { readOnly: isReadonly },
        }}
      />
    </Stack>
  );
}
