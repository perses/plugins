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

import { ClickHouseDatasourceSelect } from '../../components';
import { withQuery } from '../../query-builder/build-query';
import { QueryField } from '../../query-builder/QueryField';
import type { ClickHouseLogQuerySpec } from './click-house-log-query-types';

type ClickHouseLogQueryEditorProps = OptionsEditorProps<ClickHouseLogQuerySpec>;

export function ClickHouseLogQueryEditor(props: ClickHouseLogQueryEditorProps): ReactElement {
  const { onChange, value, isReadonly } = props;

  return (
    <Stack spacing={1.5}>
      <ClickHouseDatasourceSelect
        value={value.datasource}
        onChange={(datasource) => onChange({ ...value, datasource })}
        isReadonly={isReadonly}
      />
      <QueryField
        kind="logs"
        helpKind="logs"
        label="ClickHouse Query"
        placeholder="Enter a ClickHouse SQL query returning the time and the line of the logs"
        datasource={value.datasource}
        query={value.query}
        builder={value.builder}
        onChange={(query, builder) => onChange(withQuery(value, query, builder))}
        isReadonly={isReadonly}
      />
    </Stack>
  );
}
