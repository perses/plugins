// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// https://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import type { DatasourceStore, JsonQueryPlugin, VariableStateMap } from '@perses-dev/plugin-system';
import { datasourceSelectValueToSelector, replaceVariables } from '@perses-dev/plugin-system';
import type { JsonData } from '@perses-dev/spec';

import type {
  ResourceGraphQueryRequestParameters,
  AzureResourceManagerDatasourceClient,
} from '../../datasources/azure-resource-manager-datasource/azure-resource-manager-datasource-types';
import { replaceArrayVariablesAndSplit } from '../../utils';
import type {
  AzureResourceGraphKqlQuerySpec,
  GenericAzureResourceGraphKqlQuerySpec,
} from './azure-resource-graph-kql-query-types';
import { DATASOURCE_KIND, DEFAULT_DATASOURCE } from './constants';

export const getJsonData: JsonQueryPlugin<AzureResourceGraphKqlQuerySpec>['getJsonData'] = async (
  spec,
  context,
  abortSignal,
) => {
  return getAzureResourceGraphKqlQueryJsonData(spec, context.datasourceStore, context.variableState, abortSignal);
};

export async function getAzureResourceGraphKqlQueryJsonData(
  spec: GenericAzureResourceGraphKqlQuerySpec,
  datasourceStore: DatasourceStore,
  variableState: VariableStateMap,
  abortSignal?: AbortSignal,
): Promise<JsonData> {
  let errorMessages: string[] = [];
  // An empty query is actually valid and tries to return all resources. Don't do that.
  if (!spec.kqlQuery) {
    errorMessages.push('KQL query is required');
  }
  if (errorMessages.length > 0) {
    return { data: [], metadata: { notices: errorMessages.map((message) => ({ type: 'error', message })) } };
  }

  const listDatasourceSelectItems = await datasourceStore.listDatasourceSelectItems(DATASOURCE_KIND);
  const datasourceSelector =
    datasourceSelectValueToSelector(spec.datasource, variableState, listDatasourceSelectItems) ?? DEFAULT_DATASOURCE;
  const client = await datasourceStore.getDatasourceClient<AzureResourceManagerDatasourceClient>(datasourceSelector);

  const kqlQuery = replaceVariables(spec.kqlQuery, variableState);
  // In the case where the user provides an empty list as input (before variable replacement),
  // remap it to undefined since it is likely a mistake and would cause the query to return nothing.
  // Empty lists after variable replacement are still rejected to provide better visibility when a variable
  // is configured incorrectly.
  const subscriptions = spec.subscriptions?.length
    ? replaceArrayVariablesAndSplit(spec.subscriptions, variableState)
    : undefined;
  const managementGroups = spec.managementGroups?.length
    ? replaceArrayVariablesAndSplit(spec.managementGroups, variableState)
    : undefined;

  // Last minute checks since variables have now been expanded
  errorMessages = [];
  if (!kqlQuery) {
    errorMessages.push('KQL query is required (empty variable?)');
  }
  if (subscriptions && subscriptions.length === 0) {
    errorMessages.push('When provided, Subscriptions must contain at least one subscription (empty variable?)');
  }
  if (managementGroups && managementGroups.length === 0) {
    errorMessages.push('When provided, Management Groups must contain at least one management group (empty variable?)');
  }
  if (errorMessages.length > 0) {
    // Errors block query execution
    return { data: [], metadata: { notices: errorMessages.map((message) => ({ type: 'error', message })) } };
  }

  const request: ResourceGraphQueryRequestParameters = {
    kqlQuery,
    subscriptions,
    managementGroups,
  };

  const response = await client.resourceGraphQuery(request, abortSignal);
  return {
    data: response.data,
    metadata: {
      notices: response.warnings
        ? response.warnings.map((warning) => ({ type: 'warning', message: warning }))
        : undefined,
    },
  };
}
