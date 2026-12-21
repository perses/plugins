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

import type { StatusError } from '@perses-dev/client';
import {
  replaceVariablesInString,
  useAllVariableValues,
  useDatasourceClient,
  useDatasourceStore,
  useVariableValues,
} from '@perses-dev/plugin-system';
import type { DatasourceSelector } from '@perses-dev/spec';
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';
import { useMutation, useQuery } from '@tanstack/react-query';

import type {
  InstantQueryRequestParameters,
  MonitoredInstantQueryResponse,
  ParseQueryRequestParameters,
  ParseQueryResponse,
  PrometheusClient,
} from '../model';
import { getInterpolatedRequestOptions } from '../plugins/interpolation';
import { replacePromBuiltinVariables } from '../plugins/prometheus-time-series-query/replace-prom-builtin-variables';
import { hasComment, maskVariables } from './promql/mask-variables';

export function useParseQuery(
  content: string,
  datasource: DatasourceSelector,
  enabled?: boolean,
): UseQueryResult<ParseQueryResponse, StatusError> {
  const { data: client } = useDatasourceClient<PrometheusClient>(datasource);
  const datasourceStore = useDatasourceStore();
  const variableState = useVariableValues();

  return useQuery<ParseQueryResponse, StatusError>({
    enabled: !!client && enabled,
    queryKey: ['parseQuery', content, 'datasource', datasource],
    queryFn: async () => {
      const params: ParseQueryRequestParameters = { query: content };

      const interpolatedOptions = await getInterpolatedRequestOptions(datasourceStore, datasource, variableState);

      return await client!.parseQuery(params, interpolatedOptions);
    },
  });
}

/**
 * Formats a PromQL expression, keeping its variables ($job, $__rate_interval...) as they are.
 */
export function useFormatQuery(datasource: DatasourceSelector): UseMutationResult<string, Error, string> {
  const { data: client } = useDatasourceClient<PrometheusClient>(datasource);
  const datasourceStore = useDatasourceStore();
  const variableState = useAllVariableValues();

  return useMutation({
    mutationFn: async (content) => {
      if (!client) {
        throw new Error('The datasource is not available.');
      }
      if (hasComment(content)) {
        throw new Error('Formatting would remove the comments of the query.');
      }

      const { query, unmask } = maskVariables(content, (reference) =>
        // Any interval works here: only the kind of value matters
        replacePromBuiltinVariables(replaceVariablesInString(reference, variableState), 15000, 15000),
      );
      const interpolatedOptions = await getInterpolatedRequestOptions(datasourceStore, datasource, variableState);
      const response = await client.formatQuery({ query }, interpolatedOptions);
      if (response.data === undefined) {
        throw new Error('The datasource did not return a formatted query.');
      }

      return unmask(response.data);
    },
  });
}

export function useInstantQuery(
  content: string,
  datasource: DatasourceSelector,
  enabled?: boolean,
): UseQueryResult<MonitoredInstantQueryResponse, StatusError> {
  const { data: client } = useDatasourceClient<PrometheusClient>(datasource);
  const datasourceStore = useDatasourceStore();
  const variableState = useVariableValues();

  return useQuery<MonitoredInstantQueryResponse, StatusError>({
    enabled: !!client && enabled,
    // TODO: for some reason the caching is not working: identical nodes still fire their requests after each change made to the promQL
    queryKey: ['instantQuery', content, 'datasource', datasource.kind],
    queryFn: async () => {
      const params: InstantQueryRequestParameters = { query: content };

      const interpolatedOptions = await getInterpolatedRequestOptions(datasourceStore, datasource, variableState);

      const startTime = performance.now();
      const response = await client!.instantQuery(params, interpolatedOptions);
      const responseTime = performance.now() - startTime;

      return { ...response, responseTime };
    },
  });
}
