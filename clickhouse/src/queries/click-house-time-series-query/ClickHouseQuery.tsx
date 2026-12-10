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

import type { TimeSeriesQueryPlugin } from '@perses-dev/plugin-system';

import { queryDependencies } from '../../model/execute-query';
import type { ClickHouseTimeSeriesQuerySpec } from './click-house-query-types';
import { ClickHouseTimeSeriesQueryEditor } from './ClickHouseQueryEditor';
import { getTimeSeriesData } from './get-click-house-data';

export const ClickHouseTimeSeriesQuery: TimeSeriesQueryPlugin<ClickHouseTimeSeriesQuerySpec> = {
  getTimeSeriesData,
  OptionsEditorComponent: ClickHouseTimeSeriesQueryEditor,
  // A new query is written with the builder, which can be left for SQL.
  createInitialOptions: () => ({ query: '', builder: { table: '' } }),
  dependsOn: (spec) =>
    queryDependencies(spec.datasource, spec.query, spec.exemplarQuery, spec.seriesNameFormat, spec.minStep),
};
