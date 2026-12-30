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

import { Box, Stack, TextField } from '@mui/material';
import { createModEnterHandler } from '@perses-dev/dashboards';
import type { DatasourceSelectProps, OptionsEditorProps } from '@perses-dev/plugin-system';
import { DatasourceSelect, isVariableDatasource } from '@perses-dev/plugin-system';
import { produce } from 'immer';
import type { ChangeEvent, ReactElement } from 'react';
import { useCallback } from 'react';

import { IoTDBQLEditor } from '../../components';
import { queryExample } from '../../components/constants';
import { DATASOURCE_KIND, DEFAULT_DATASOURCE } from '../constants';
import { useQueryState } from '../query-editor-model';
import type { IoTDBTimeSeriesQuerySpec } from './iotdb-query-types';

type IoTDBTimeSeriesQueryEditorProps = OptionsEditorProps<IoTDBTimeSeriesQuerySpec>;

function parseLabelColumns(value: string): string[] | undefined {
  const columns = value
    .split(',')
    .map((column) => column.trim())
    .filter((column) => column !== '');
  return columns.length > 0 ? columns : undefined;
}

export function IoTDBTimeSeriesQueryEditor(props: IoTDBTimeSeriesQueryEditorProps): ReactElement {
  const { onChange, value, isReadonly } = props;
  const selectedDatasource = value.datasource ?? DEFAULT_DATASOURCE;
  const { query, handleQueryChange, handleQueryBlur } = useQueryState(props);

  const handleDatasourceChange: DatasourceSelectProps['onChange'] = (newDatasourceSelection) => {
    if (!isVariableDatasource(newDatasourceSelection) && newDatasourceSelection.kind === DATASOURCE_KIND) {
      onChange(
        produce(value, (draft) => {
          draft.datasource = newDatasourceSelection;
        }),
      );
      return;
    }
    throw new Error('Got unexpected non IoTDB datasource selection');
  };

  const handleDatabaseChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      onChange(
        produce(value, (draft) => {
          draft.database = event.target.value || undefined;
        }),
      );
    },
    [onChange, value],
  );

  const handleLabelColumnsChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      onChange(
        produce(value, (draft) => {
          draft.labelColumns = parseLabelColumns(event.target.value);
        }),
      );
    },
    [onChange, value],
  );

  const handleQueryExecute = (queryText: string): void => {
    onChange(
      produce(value, (draft) => {
        draft.query = queryText;
      }),
    );
  };

  const handleIoTDBQueryChange = useCallback(
    (nextQuery: string) => {
      handleQueryChange(nextQuery);
    },
    [handleQueryChange],
  );

  return (
    <Stack spacing={1.5}>
      <DatasourceSelect
        datasourcePluginKind={DATASOURCE_KIND}
        value={selectedDatasource}
        onChange={handleDatasourceChange}
        label="IoTDB Datasource"
        notched
      />
      <TextField
        fullWidth
        label="Database"
        value={value.database ?? ''}
        onChange={handleDatabaseChange}
        helperText="Sent as the REST request database. Leave empty when the SQL qualifies the table names."
        InputProps={{ readOnly: isReadonly }}
      />
      <TextField
        fullWidth
        label="Label columns"
        value={value.labelColumns?.join(', ') ?? ''}
        onChange={handleLabelColumnsChange}
        helperText="Comma-separated columns to use as labels instead of values, for example numeric tags."
        InputProps={{ readOnly: isReadonly }}
      />
      <IoTDBQLEditor
        value={query}
        onChange={handleIoTDBQueryChange}
        onBlur={handleQueryBlur}
        onKeyDown={createModEnterHandler(() => handleQueryExecute(query))}
        readOnly={isReadonly}
      />
      <details>
        <Box component="summary" sx={{ cursor: 'pointer', fontSize: '12px', color: 'text.secondary', mb: 1 }}>
          Query Examples
        </Box>
        <Box
          sx={(theme) => ({
            fontSize: '11px',
            color: theme.palette.text.secondary,
            backgroundColor: theme.palette.background.default,
            padding: '8px',
            borderRadius: '4px',
            fontFamily: 'Monaco, Menlo, "Ubuntu Mono", monospace',
            whiteSpace: 'pre-wrap',
            lineHeight: '1.3',
          })}
        >
          {queryExample}
        </Box>
      </details>
    </Stack>
  );
}
