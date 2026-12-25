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

import { dependsOn, getTimeSeriesData } from './get-influxdb-time-series-data';
import type { InfluxDBTimeSeriesQuerySpec } from './influxdb-time-series-query-types';
import { InfluxDBTimeSeriesQueryEditor } from './InfluxDBTimeSeriesQueryEditor';

export const InfluxDBTimeSeriesQuery: TimeSeriesQueryPlugin<InfluxDBTimeSeriesQuerySpec> = {
  getTimeSeriesData,
  dependsOn,
  OptionsEditorComponent: InfluxDBTimeSeriesQueryEditor,
  createInitialOptions: () => ({ query: '' }),
};
