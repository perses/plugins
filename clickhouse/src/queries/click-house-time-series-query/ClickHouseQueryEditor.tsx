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
import { VariableContext } from '@perses-dev/plugin-system';
import type { ReactElement } from 'react';
import { useContext } from 'react';

import { ClickHouseDatasourceSelect, QueryHelp, SQLField } from '../../components';
import { useQueryView } from '../../components/query-view';
import { withQuery } from '../../query-builder/build-query';
import { resultLabels } from '../../query-builder/parse-query';
import { QueryField } from '../../query-builder/QueryField';
import type { SuggestOption } from '../../query-builder/SuggestInput';
import { SuggestInput } from '../../query-builder/SuggestInput';
import type { ClickHouseTimeSeriesQuerySpec } from './click-house-query-types';
import { ExemplarBuilder, withBuilderExemplars } from './ExemplarBuilder';

type ClickHouseTimeSeriesQueryEditorProps = OptionsEditorProps<ClickHouseTimeSeriesQuerySpec>;

// Usual intervals data is written at.
const STEPS = ['10s', '15s', '30s', '1m', '5m', '10m', '15m', '30m', '1h'];

/** stepOptions suggests the usual intervals of the data, then the variables that may hold one. */
function stepOptions(variables: string[]): SuggestOption[] {
  return [
    ...STEPS.map((value) => ({ value, group: 'Intervals' })),
    ...variables.map((name) => ({ value: `$${name}`, group: 'Variables' })),
  ];
}

/** seriesNameOptions suggests names of series made of the labels the query returns: each one, then all of them. */
export function seriesNameOptions(query: string): SuggestOption[] {
  const labels = resultLabels(query).map((label) => `{{${label}}}`);
  const options = labels.map((value) => ({ value, group: 'Labels of the query' }));
  if (labels.length > 1) options.push({ value: labels.join(' - '), group: 'Labels of the query' });
  return options;
}

export function ClickHouseTimeSeriesQueryEditor(props: ClickHouseTimeSeriesQueryEditorProps): ReactElement {
  const { onChange, value, isReadonly } = props;
  // The explorer tells whether the result is displayed as a table. A query of the builder tells it too.
  const view = useQueryView();
  const isTable = value.builder === undefined ? view === 'table' : value.builder.format === 'table';
  // The table of the explorer shows the result as it is: the names of the series, the step and the exemplars are for
  // graphs.
  const isGraphed = view !== 'table';
  const variables = useContext(VariableContext);
  // The builder writes the exemplar query too, unless one was written by hand: it is then edited as SQL.
  const { builder } = value;
  const hasExemplarBuilder = builder !== undefined && (builder.exemplars === true || !value.exemplarQuery?.trim());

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
        onChange={(query, next) => onChange(withBuilderExemplars(withQuery(value, query, next), value))}
        initialBuilder={view === 'table' ? { format: 'table' } : undefined}
        isReadonly={isReadonly}
      />
      {/* The table of the explorer shows the result as it is: these settings are for graphs. */}
      {isGraphed ? (
        <>
          <Stack direction="row" spacing={1.5}>
            <SuggestInput
              label="Series Name Format"
              value={value.seriesNameFormat ?? ''}
              options={seriesNameOptions(value.query ?? '')}
              onChange={(seriesNameFormat) => onChange({ ...value, seriesNameFormat: seriesNameFormat || undefined })}
              placeholder="Example: {{ServiceName}} - {{SpanName}}"
              helperText="Text of the legend: each {{label}} is replaced by the value of the label of the series."
              isReadonly={isReadonly}
            />
            <SuggestInput
              label="Min Step"
              value={value.minStep ?? ''}
              options={stepOptions(Object.keys(variables?.state ?? {}))}
              onChange={(minStep) => onChange({ ...value, minStep: minStep.trim() || undefined })}
              placeholder="Example: 1m"
              helperText="Lower bound of the interval of the macros, such as the interval the data is written at."
              isReadonly={isReadonly}
              sx={{ width: 280, flexShrink: 0 }}
            />
          </Stack>
          {hasExemplarBuilder ? (
            <ExemplarBuilder
              builder={builder}
              datasource={value.datasource}
              isReadonly={isReadonly}
              onChange={(nextBuilder, exemplarQuery) => {
                const { exemplarQuery: _previous, ...rest } = value;
                onChange({ ...rest, builder: nextBuilder, ...(exemplarQuery !== undefined && { exemplarQuery }) });
              }}
            />
          ) : (
            <>
              <SQLField
                label="Exemplar Query (optional)"
                value={value.exemplarQuery}
                onChange={(exemplarQuery) =>
                  onChange({ ...value, exemplarQuery: exemplarQuery.trim() ? exemplarQuery : undefined })
                }
                datasource={value.datasource}
                placeholder="Enter a ClickHouse SQL query returning the exemplars of the series"
                isReadonly={isReadonly}
              />
              <QueryHelp
                kind="exemplars"
                hideMacros
                onUseExample={isReadonly ? undefined : (exemplarQuery): void => onChange({ ...value, exemplarQuery })}
              />
            </>
          )}
        </>
      ) : null}
    </Stack>
  );
}
