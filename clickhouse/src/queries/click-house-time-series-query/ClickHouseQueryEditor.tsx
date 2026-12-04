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

import { Stack } from '@mui/material';
import type { OptionsEditorProps } from '@perses-dev/plugin-system';
import type { ReactElement } from 'react';

import { ClickHouseDatasourceSelect, DraftTextField, QueryHelp, SQLField } from '../../components';
import { useQueryView } from '../../components/query-view';
import { withQuery } from '../../query-builder/build-query';
import { QueryField } from '../../query-builder/QueryField';
import type { ClickHouseTimeSeriesQuerySpec } from './click-house-query-types';

type ClickHouseTimeSeriesQueryEditorProps = OptionsEditorProps<ClickHouseTimeSeriesQuerySpec>;

export function ClickHouseTimeSeriesQueryEditor(props: ClickHouseTimeSeriesQueryEditorProps): ReactElement {
  const { onChange, value, isReadonly } = props;
  // The explorer tells whether the result is displayed as a table. A query of the builder tells it too.
  const view = useQueryView();
  const isTable = value.builder === undefined ? view === 'table' : value.builder.format === 'table';

  return (
    <Stack spacing={1.5}>
      <ClickHouseDatasourceSelect
        value={value.datasource}
        onChange={(datasource) => onChange({ ...value, datasource })}
        isReadonly={isReadonly}
      />
      <QueryField
        kind="time-series"
        helpKind={isTable ? 'table' : 'time-series'}
        label="ClickHouse Query"
        placeholder={
          isTable
            ? 'Enter a ClickHouse SQL query returning the rows of the table'
            : 'Enter a ClickHouse SQL query returning a time column and the values of the series'
        }
        datasource={value.datasource}
        query={value.query}
        builder={value.builder}
        onChange={(query, builder) => onChange(withQuery(value, query, builder))}
        initialBuilder={view === 'table' ? { format: 'table' } : undefined}
        isReadonly={isReadonly}
      />
      <Stack direction="row" spacing={1.5}>
        <DraftTextField
          label="Series Name Format"
          value={value.seriesNameFormat}
          onChange={(seriesNameFormat) => onChange({ ...value, seriesNameFormat: seriesNameFormat || undefined })}
          placeholder="Example: {{ServiceName}} - {{SpanName}}"
          helperText="Text of the legend: each {{label}} is replaced by the value of the label of the series."
          isReadonly={isReadonly}
        />
        <DraftTextField
          label="Min Step"
          value={value.minStep}
          onChange={(minStep) => onChange({ ...value, minStep: minStep.trim() || undefined })}
          placeholder="Example: 1m"
          helperText="Lower bound of the interval of the macros, such as the interval the data is written at."
          isReadonly={isReadonly}
          fullWidth={false}
          sx={{ width: 280, flexShrink: 0 }}
        />
      </Stack>
      <SQLField
        label="Exemplar Query (optional)"
        value={value.exemplarQuery}
        onChange={(exemplarQuery) =>
          onChange({ ...value, exemplarQuery: exemplarQuery.trim() ? exemplarQuery : undefined })
        }
        placeholder="Enter a ClickHouse SQL query returning the exemplars of the series"
        isReadonly={isReadonly}
      />
      <QueryHelp
        kind="exemplars"
        hideMacros
        onUseExample={isReadonly ? undefined : (exemplarQuery): void => onChange({ ...value, exemplarQuery })}
      />
    </Stack>
  );
}
