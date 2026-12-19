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

import type { DatasourcePlugin } from '@perses-dev/plugin-system';
import type { BuiltinVariableDefinition } from '@perses-dev/spec';

import type { LokiClient } from '../../model/loki-client';
import {
  query,
  queryRange,
  labels,
  labelValues,
  series,
  volume,
  volumeRange,
  indexStats,
} from '../../model/loki-client';
import type { LokiDatasourceSpec } from './loki-datasource-types';
import { LokiDatasourceEditor } from './LokiDatasourceEditor';

const createClient: DatasourcePlugin<LokiDatasourceSpec, LokiClient>['createClient'] = (spec, options) => {
  const { directUrl, proxy } = spec;
  const { proxyUrl, fetch: customFetch } = options;

  const datasourceUrl = directUrl ?? proxyUrl;
  if (datasourceUrl === undefined) {
    throw new Error('No URL specified for Loki client. You can use directUrl in the spec to configure it.');
  }

  const specHeaders = proxy?.spec.headers;

  return {
    options: {
      datasourceUrl,
    },
    query: (params, headers) => query(params, { datasourceUrl, headers: headers ?? specHeaders, fetch: customFetch }),
    queryRange: (params, headers) =>
      queryRange(params, { datasourceUrl, headers: headers ?? specHeaders, fetch: customFetch }),
    labels: (params, headers) => labels(params, { datasourceUrl, headers: headers ?? specHeaders, fetch: customFetch }),
    labelValues: (params, headers) =>
      labelValues(params, { datasourceUrl, headers: headers ?? specHeaders, fetch: customFetch }),
    series: (match, start, end, headers) =>
      series(match, start, end, { datasourceUrl, headers: headers ?? specHeaders, fetch: customFetch }),
    volume: (params, headers) => volume(params, { datasourceUrl, headers: headers ?? specHeaders, fetch: customFetch }),
    volumeRange: (params, headers) =>
      volumeRange(params, { datasourceUrl, headers: headers ?? specHeaders, fetch: customFetch }),
    indexStats: (query, start, end, headers) =>
      indexStats(query, start, end, { datasourceUrl, headers: headers ?? specHeaders, fetch: customFetch }),
  };
};

// Placeholders, replaced with the step by the time series query.
const getBuiltinVariableDefinitions: () => BuiltinVariableDefinition[] = () => [
  {
    kind: 'BuiltinVariable',
    spec: {
      name: '__interval',
      value: () => '$__interval',
      source: 'Loki',
      display: {
        name: '__interval',
        description:
          'The spacing between data points of a metric query, calculated from the time range and the panel width, with a minimum of 15s. Use it as the range of functions like count_over_time() to get one non-overlapping window per point.',
        hidden: true,
      },
    },
  },
  {
    kind: 'BuiltinVariable',
    spec: {
      name: '__interval_ms',
      value: () => '$__interval_ms',
      source: 'Loki',
      display: {
        name: '__interval_ms',
        description: 'Same as $__interval but in milliseconds.',
        hidden: true,
      },
    },
  },
];

export const LokiDatasource: DatasourcePlugin<LokiDatasourceSpec, LokiClient> = {
  createClient,
  getBuiltinVariableDefinitions,
  OptionsEditorComponent: LokiDatasourceEditor,
  createInitialOptions: () => ({ directUrl: '' }),
};
