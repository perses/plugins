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

import { UserFriendlyError } from '@perses-dev/client';
import type { DatasourcePlugin } from '@perses-dev/plugin-system';

import type {
  AzureResourceManagerDatasourceSpec,
  AzureResourceManagerDatasourceClient,
  ResourceGraphQueryRequestParameters,
  AzureResourceGraphApiRequestBody,
  AzureResourceGraphApiSuccessResponseBody,
  AzureResourceGraphApiErrorResponseBody,
} from './azure-resource-manager-datasource-types';
import { AzureResourceManagerDatasourceEditor } from './AzureResourceManagerDatasourceEditor';
import { AZURE_RESOURCE_GRAPH_API_VERSION, AZURE_RESOURCE_GRAPH_MAX_REQUESTS_PER_QUERY_DEFAULT } from './constants';

interface ResourceGraphPageResult {
  responses: AzureResourceGraphApiSuccessResponseBody[];
  warnings: string[];
  error?: UserFriendlyError;
}

const createClient: DatasourcePlugin<
  AzureResourceManagerDatasourceSpec,
  AzureResourceManagerDatasourceClient
>['createClient'] = (spec, options) => {
  const { directUrl, proxy, maxRequestsPerQuery } = spec;
  const { proxyUrl } = options;

  // Use the direct URL if specified, but fallback to the proxyUrl by default if not specified
  const datasourceUrl = directUrl ?? proxyUrl;
  if (datasourceUrl === undefined) {
    throw new Error(
      'No URL specified for AzureResourceManagerDatasource client. You can use directUrl in the spec to configure it.',
    );
  }

  const specHeaders = proxy?.spec.headers;

  return {
    options: {
      datasourceUrl,
    },
    resourceGraphQuery: async (resourceGraphParams, abortSignal) => {
      let url = `${datasourceUrl}/providers/Microsoft.ResourceGraph/resources`;
      url += '?' + new URLSearchParams({ 'api-version': AZURE_RESOURCE_GRAPH_API_VERSION });

      const fetchPages = async (
        skipToken: string | undefined,
        requestsRemaining: number,
        recordCount: number = 0,
      ): Promise<ResourceGraphPageResult> => {
        const warnings: string[] = [];
        if (requestsRemaining <= 0) {
          // Reaching here is either an implementation error or was called with too few requests remaining
          return { responses: [], warnings };
        }

        const init = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...specHeaders },
          body: JSON.stringify(buildResourceGraphRequestBody(resourceGraphParams, skipToken)),
        };
        // Note: using the fetch provider from options.fetch is explicitly avoided since it always provides a default
        // fetch implementation, and that default does not know how to parse error responses from the Azure API in a
        // user readable way (errors are parsed as '[object Object]'). It is also not reasonable to assume that any
        // non default fetch implementation provided would be able to parse it correctly either.
        // TODO: Update perses/shared to support the Azure plugins usecase.
        const response = await globalThis.fetch(url, { ...init, signal: abortSignal });
        if (!response.ok) {
          let errorMessage = `Azure resource graph request failed with status ${response.status}`;
          try {
            const errorBody: AzureResourceGraphApiErrorResponseBody = await response.json();
            errorMessage += `: ${errorBody.error.code} - ${errorBody.error.message}`;
          } catch {
            // Response body wasn't valid JSON matching the expected error shape; fall back to the generic message.
          }
          return { responses: [], warnings, error: new UserFriendlyError(errorMessage, response.status) };
        }

        const successBody: AzureResourceGraphApiSuccessResponseBody = await response.json();

        const currentRecordCount = recordCount + successBody.count;
        if (successBody.resultTruncated === 'true') {
          warnings.push(
            `Query result truncated by Azure (returned ${currentRecordCount} of ${successBody.totalRecords} records)`,
          );
        }
        if (successBody.$skipToken === undefined) {
          return { responses: [successBody], warnings };
        } else if (requestsRemaining - 1 <= 0) {
          // Cannot perform another request despite having a skip token
          warnings.push(
            `Query result truncated due to datasource max requests per query limit (returned ${currentRecordCount} of ${successBody.totalRecords} records)`,
          );
          return { responses: [successBody], warnings };
        }

        const fetchResult = await fetchPages(successBody.$skipToken, requestsRemaining - 1, currentRecordCount);
        fetchResult.responses.unshift(successBody);
        fetchResult.warnings.unshift(...warnings);
        return fetchResult;
      };

      const fetchResult: ResourceGraphPageResult = await fetchPages(
        undefined,
        maxRequestsPerQuery ?? AZURE_RESOURCE_GRAPH_MAX_REQUESTS_PER_QUERY_DEFAULT,
      );

      if (fetchResult.error) {
        if (fetchResult.responses.length === 0) {
          // If everything failed (i.e. the first request failed), return a very visible error.
          throw fetchResult.error;
        }
        // Otherwise, return the error as a warning as some data was still successfully fetched.
        fetchResult.warnings.push(`Failed on page ${fetchResult.responses.length + 1}: ${fetchResult.error.message}`);
      }

      return {
        data: fetchResult.responses.flatMap((response) => response.data),
        warnings: fetchResult.warnings.length > 0 ? fetchResult.warnings : undefined,
      };
    },
  };
};

export const AzureResourceManagerDatasource: DatasourcePlugin<
  AzureResourceManagerDatasourceSpec,
  AzureResourceManagerDatasourceClient
> = {
  createClient,
  OptionsEditorComponent: AzureResourceManagerDatasourceEditor,
  createInitialOptions: () => ({
    directUrl: '',
    maxRequestsPerQuery: AZURE_RESOURCE_GRAPH_MAX_REQUESTS_PER_QUERY_DEFAULT,
  }),
};

function buildResourceGraphRequestBody(
  resourceGraphParams: ResourceGraphQueryRequestParameters,
  skipToken?: string,
): AzureResourceGraphApiRequestBody {
  return {
    query: resourceGraphParams.kqlQuery,
    // Prefer subscriptions over management groups if both are provided.
    subscriptions: resourceGraphParams.subscriptions,
    managementGroups: resourceGraphParams.subscriptions ? undefined : resourceGraphParams.managementGroups,
    options: skipToken ? { $skipToken: skipToken } : undefined,
  };
}
