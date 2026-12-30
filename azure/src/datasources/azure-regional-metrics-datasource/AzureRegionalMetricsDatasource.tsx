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
  AzureRegionalMetricsDatasourceSpec,
  AzureRegionalMetricsDatasourceClient,
  AzureMetricsBatchQueryRequestOptions,
  AzureMetricsBatchApiSuccessResponseBody,
  AzureMetricsBatchApiErrorResponseBody,
  AzureMetricsBatchApiRequestBody,
} from './azure-regional-metrics-datasource-types';
import { AzureRegionalMetricsDatasourceEditor } from './AzureRegionalMetricsDatasourceEditor';
import {
  AZURE_METRICS_BATCH_API_VERSION,
  AZURE_METRICS_BATCH_MAX_REQUESTS_PER_QUERY_DEFAULT,
  AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH,
} from './constants';

const createClient: DatasourcePlugin<
  AzureRegionalMetricsDatasourceSpec,
  AzureRegionalMetricsDatasourceClient
>['createClient'] = (spec, options) => {
  const { directUrl, proxy, maxRequestsPerQuery } = spec;
  const { proxyUrl } = options;

  // Use the direct URL if specified, but fallback to the proxyUrl by default if not specified
  const datasourceUrl = directUrl ?? proxyUrl;
  if (datasourceUrl === undefined) {
    throw new Error(
      'No URL specified for AzureRegionalMetricsDatasource client. You can use directUrl in the spec to configure it.',
    );
  }

  const specHeaders = proxy?.spec.headers;

  return {
    options: {
      datasourceUrl,
    },
    metricsBatchQuery: async (metricsBatchOptions, abortSignal) => {
      const {
        metricNames,
        metricNamespace,
        aggregations,
        endTime,
        filter,
        interval,
        orderBy,
        rollupBy,
        startTime,
        top,
      } = metricsBatchOptions.queryParameters;

      const params = new URLSearchParams({
        'api-version': AZURE_METRICS_BATCH_API_VERSION,
        metricnames: metricNames.join(','),
        metricnamespace: metricNamespace,
      });
      if (aggregations !== undefined) params.set('aggregation', aggregations.join(','));
      if (endTime !== undefined) params.set('endtime', endTime.toISOString());
      if (filter !== undefined) params.set('filter', filter);
      if (interval !== undefined) params.set('interval', interval);
      if (orderBy !== undefined) params.set('orderby', orderBy);
      if (rollupBy !== undefined) params.set('rollupby', rollupBy);
      if (startTime !== undefined) params.set('starttime', startTime.toISOString());
      if (top !== undefined) params.set('top', String(top));
      const url =
        `${datasourceUrl}/subscriptions/${encodeURIComponent(metricsBatchOptions.subscriptionId)}/metrics:getBatch?` +
        params;

      const maxRequests = maxRequestsPerQuery ?? AZURE_METRICS_BATCH_MAX_REQUESTS_PER_QUERY_DEFAULT;
      const maxRequestsReached =
        maxRequests * AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH < metricsBatchOptions.resourceIds.length;
      const resourceIdBatches = chunkArray(
        metricsBatchOptions.resourceIds,
        AZURE_METRICS_BATCH_MAX_RESOURCE_IDS_PER_BATCH,
        maxRequests,
      );

      const responses = await Promise.allSettled(
        resourceIdBatches.map(async (resourceIds): Promise<AzureMetricsBatchApiSuccessResponseBody> => {
          const init = {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...specHeaders },
            body: JSON.stringify(buildMetricsBatchRequestBody({ ...metricsBatchOptions, resourceIds })),
          };

          // Note: using the fetch provider from options.fetch is explicitly avoided since it always provides a default
          // fetch implementation, and that default does not know how to parse error responses from the Azure API in a
          // user readable way (errors are parsed as '[object Object]'). It is also not reasonable to assume that any
          // non default fetch implementation provided would be able to parse it correctly either.
          // TODO: Update perses/shared to support the Azure plugins usecase.
          const response = await globalThis.fetch(url, { ...init, signal: abortSignal });
          if (!response.ok) {
            let errorMessage = `Azure metrics batch request failed with status ${response.status}`;
            try {
              const errorBody: AzureMetricsBatchApiErrorResponseBody = await response.json();
              errorMessage += `: ${errorBody.error.code} - ${errorBody.error.message}`;
            } catch {
              // Response body wasn't valid JSON matching the expected error shape; fall back to the generic message.
            }
            throw new UserFriendlyError(errorMessage, response.status);
          } else {
            const successBody: AzureMetricsBatchApiSuccessResponseBody = await response.json();
            return successBody;
          }
        }),
      );

      let success = false;
      const batchFailureMap: Record<string, number[]> = {}; // Maps error reasons to batch numbers to aggregate failures
      const metricFailureMap: Record<string, { metricName: Record<string, string[]>; errorMessage: string }> = {}; // Maps error codes to metric names (which maps to a list of resources) + error messages to aggregate failures
      responses.forEach((response, index) => {
        if (response.status === 'rejected') {
          const reason = parseErrorReason(response.reason);
          if (!batchFailureMap[reason]) {
            batchFailureMap[reason] = [];
          }
          batchFailureMap[reason].push(index + 1);
        } else if (response.status === 'fulfilled') {
          success = true;
          // Warn if Azure reports any failed metrics.
          for (const resource of response.value.values) {
            for (const metric of resource.value) {
              if (metric.errorCode && metric.errorCode !== 'Success') {
                const metricErrorCode = metric.errorCode;
                if (!metricFailureMap[metricErrorCode]) {
                  metricFailureMap[metricErrorCode] = { metricName: {}, errorMessage: metric.errorMessage ?? '' };
                }
                const metricName = metric.name.value;
                if (!metricFailureMap[metricErrorCode].metricName[metricName]) {
                  metricFailureMap[metricErrorCode].metricName[metricName] = [];
                }
                metricFailureMap[metricErrorCode].metricName[metricName].push(`'${resource.resourceid}'`);
              }
            }
          }
        }
      });

      // Compile any failures into warnings.
      const warnings: string[] = [];
      for (const [errorCode, { metricName, errorMessage }] of Object.entries(metricFailureMap)) {
        for (const [name, resources] of Object.entries(metricName)) {
          const resourceMore = resources.length > 1 ? ` + ${resources.length - 1} more` : '';
          warnings.push(
            `Error on metric '${name}': ${errorCode}${errorMessage ? ` - ${errorMessage}` : ''} (for resource(s) ${resources[0] ?? ''}${resourceMore})`,
          );
        }
      }
      if (maxRequestsReached) {
        warnings.push('Query result truncated due to datasource max requests per query limit.');
      }
      for (const [reason, batches] of Object.entries(batchFailureMap)) {
        // This warning is pushed last since shared/dashboards/src/components/Panel/PanelActions.tsx selects the last warning.
        warnings.push(`Failure on batch(es) ${batches.join(',')}: ${reason}`);
      }

      // If everything failed, throw a more obvious error with all the warnings included.
      if (!success) {
        throw new Error(`metricsBatchQuery all requests failed! ${warnings.join('; ')};`);
      }

      return {
        values: responses
          .filter((response) => response.status === 'fulfilled')
          .flatMap((response) => response.value.values),
        warnings: warnings.length > 0 ? warnings : undefined,
      };
    },
  };
};

export const AzureRegionalMetricsDatasource: DatasourcePlugin<
  AzureRegionalMetricsDatasourceSpec,
  AzureRegionalMetricsDatasourceClient
> = {
  createClient,
  OptionsEditorComponent: AzureRegionalMetricsDatasourceEditor,
  createInitialOptions: () => ({ directUrl: '' }),
};

function buildMetricsBatchRequestBody(
  metricsBatchOptions: AzureMetricsBatchQueryRequestOptions,
): AzureMetricsBatchApiRequestBody {
  return {
    resourceids: metricsBatchOptions.resourceIds,
  };
}

function chunkArray<T>(items: T[], chunkSize: number, maxChunks?: number): T[][] {
  const chunks: T[][] = [];
  const maxIndex = Math.min(items.length, (maxChunks ?? Infinity) * chunkSize);
  for (let i = 0; i < maxIndex; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

function parseErrorReason(reason: unknown): string {
  if (reason instanceof Error) {
    return reason.message;
  }
  if (reason === null || reason === undefined) {
    return 'Unknown error';
  }
  return String(reason);
}
