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

import { Box, Button, Checkbox, FormControl, FormControlLabel, IconButton, Stack, TextField } from '@mui/material';
import type { DatasourceSelectProps, OptionsEditorProps } from '@perses-dev/plugin-system';
import { DatasourceSelect } from '@perses-dev/plugin-system';
import { produce } from 'immer';
import DeleteIcon from 'mdi-material-ui/Delete';
import PlusIcon from 'mdi-material-ui/Plus';
import type { ChangeEvent, ReactElement } from 'react';
import { useCallback, useId, useState } from 'react';

import {
  ALERTMANAGER_DATASOURCE_KIND,
  DEFAULT_ALERTMANAGER,
  isAlertManagerDatasourceSelector,
  isDefaultAlertManagerSelector,
} from '../../model';
import type { AlertManagerLabelValuesVariableOptions } from '../types';

export type AlertManagerLabelValuesVariableEditorProps = OptionsEditorProps<AlertManagerLabelValuesVariableOptions>;

type AlertStateField = 'active' | 'silenced' | 'inhibited' | 'unprocessed';

export function AlertManagerLabelValuesVariableEditor(props: AlertManagerLabelValuesVariableEditorProps): ReactElement {
  const { onChange, value, isReadonly } = props;
  const datasourceSelectValue = value.datasource ?? DEFAULT_ALERTMANAGER;
  const datasourceSelectLabelID = useId();
  const filters = value.filters ?? [];

  const [filterIds, setFilterIds] = useState(() => ({
    ids: filters.map((_, index) => index),
    nextId: filters.length,
  }));
  let currentFilterIds = filterIds.ids;
  if (filterIds.ids.length !== filters.length) {
    const ids = filterIds.ids.slice(0, filters.length);
    let nextId = filterIds.nextId;
    while (ids.length < filters.length) {
      ids.push(nextId++);
    }
    currentFilterIds = ids;
    setFilterIds({ ids, nextId });
  }

  const handleDatasourceChange: DatasourceSelectProps['onChange'] = useCallback(
    (next) => {
      if (isAlertManagerDatasourceSelector(next)) {
        onChange(
          produce(value, (draft) => {
            draft.datasource = isDefaultAlertManagerSelector(next) ? undefined : next;
          }),
        );
        return;
      }

      throw new Error('Got unexpected non-AlertManager datasource selector');
    },
    [onChange, value],
  );

  const handleLabelNameChange = useCallback(
    (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
      onChange(
        produce(value, (draft) => {
          draft.labelName = event.target.value;
        }),
      );
    },
    [onChange, value],
  );

  const handleStateChange = useCallback(
    (field: AlertStateField, checked: boolean): void => {
      onChange(
        produce(value, (draft) => {
          draft[field] = checked;
        }),
      );
    },
    [onChange, value],
  );

  const handleFilterChange = useCallback(
    (index: number, nextFilter: string): void => {
      onChange(
        produce(value, (draft) => {
          if (!draft.filters) {
            draft.filters = [];
          }
          draft.filters[index] = nextFilter;
        }),
      );
    },
    [onChange, value],
  );

  const handleAddFilter = useCallback((): void => {
    setFilterIds(({ ids, nextId }) => ({ ids: [...ids, nextId], nextId: nextId + 1 }));
    onChange(
      produce(value, (draft) => {
        draft.filters = [...(draft.filters ?? []), ''];
      }),
    );
  }, [onChange, value]);

  const handleRemoveFilter = useCallback(
    (index: number): void => {
      setFilterIds((previous) => ({ ...previous, ids: previous.ids.filter((_, i) => i !== index) }));
      onChange(
        produce(value, (draft) => {
          const nextFilters = (draft.filters ?? []).filter((_, i) => i !== index);
          draft.filters = nextFilters.length > 0 ? nextFilters : undefined;
        }),
      );
    },
    [onChange, value],
  );

  return (
    <Stack spacing={2}>
      <FormControl margin="dense" fullWidth={false}>
        <DatasourceSelect
          datasourcePluginKind={ALERTMANAGER_DATASOURCE_KIND}
          value={datasourceSelectValue}
          onChange={handleDatasourceChange}
          readOnly={isReadonly}
          labelId={datasourceSelectLabelID}
          label="Alert Manager Datasource"
          notched
        />
      </FormControl>
      <TextField
        label="Label Name"
        required
        size="small"
        value={value.labelName ?? ''}
        onChange={handleLabelNameChange}
        placeholder="e.g. severity"
        slotProps={{
          input: {
            readOnly: isReadonly,
          },
        }}
      />
      <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
        <FormControlLabel
          control={
            <Checkbox
              checked={value.active ?? true}
              disabled={isReadonly}
              onChange={(event) => handleStateChange('active', event.target.checked)}
            />
          }
          label="Active"
        />
        <FormControlLabel
          control={
            <Checkbox
              checked={value.silenced ?? true}
              disabled={isReadonly}
              onChange={(event) => handleStateChange('silenced', event.target.checked)}
            />
          }
          label="Silenced"
        />
        <FormControlLabel
          control={
            <Checkbox
              checked={value.inhibited ?? true}
              disabled={isReadonly}
              onChange={(event) => handleStateChange('inhibited', event.target.checked)}
            />
          }
          label="Inhibited"
        />
        <FormControlLabel
          control={
            <Checkbox
              checked={value.unprocessed ?? true}
              disabled={isReadonly}
              onChange={(event) => handleStateChange('unprocessed', event.target.checked)}
            />
          }
          label="Unprocessed"
        />
      </Stack>
      <Stack spacing={1}>
        {filters.map((filter, index) => (
          <Stack key={currentFilterIds[index]} direction="row" spacing={1} alignItems="center">
            <TextField
              fullWidth
              size="small"
              label={filters.length > 1 ? `Filter ${index + 1}` : 'Filter'}
              value={filter}
              placeholder='e.g. severity="critical" or namespace=~"$namespace"'
              onChange={(event) => handleFilterChange(index, event.target.value)}
              slotProps={{
                input: {
                  readOnly: isReadonly,
                },
              }}
            />
            <IconButton
              size="small"
              aria-label={`Remove filter ${index + 1}`}
              disabled={isReadonly}
              onClick={() => handleRemoveFilter(index)}
            >
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Stack>
        ))}
        <Box>
          <Button
            variant="outlined"
            color="secondary"
            size="small"
            startIcon={<PlusIcon />}
            disabled={isReadonly}
            onClick={handleAddFilter}
          >
            Add Filter
          </Button>
        </Box>
      </Stack>
    </Stack>
  );
}
