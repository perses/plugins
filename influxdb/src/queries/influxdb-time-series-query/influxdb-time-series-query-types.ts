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

import type { DatasourceSelectValue } from '@perses-dev/plugin-system';

export type InfluxDBQueryLanguage = 'influxql' | 'sql' | 'flux';

export interface InfluxDBTimeSeriesQuerySpec {
  datasource?: DatasourceSelectValue;
  query: string;
  /** Defaults to InfluxQL for a v1 datasource and SQL for a v3 datasource. */
  queryLanguage?: InfluxDBQueryLanguage;
  /** SQL only: column holding the time. Detected when not set. */
  timeColumn?: string;
  /** InfluxQL and SQL: columns turned into series. Every column that is not a label when not set. */
  valueColumns?: string[];
  /** InfluxQL and SQL: columns splitting the series. The text columns when not set. */
  labelColumns?: string[];
  /** Lower bound, in seconds, of the interval behind `$__interval`. */
  minStep?: number;
  /** Legend format, `{{label}}` is replaced by the value of the label. */
  seriesNameFormat?: string;
}
