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

import type { FetchFn, RequestHeaders } from '@perses-dev/client';

import { parseJsonPreservingLargeIntegers } from './iotdb-json';

export const MAX_ROWS = 10_000;
export const QUERY_PATH = 'rest/table/v1/query';
export const PING_PATH = 'ping';

export interface IoTDBQueryParams {
  query: string;
  database?: string;
  start?: string;
  end?: string;
  signal?: AbortSignal;
}

export interface IoTDBQueryOptions {
  datasourceUrl: string;
  headers?: RequestHeaders;
  fetch?: FetchFn;
}

export interface IoTDBQueryData {
  columns: string[];
  dataTypes: string[];
  rows: unknown[][];
  /** True when the response reached the row limit requested by the plugin. */
  truncated: boolean;
}

export interface IoTDBQueryResponse {
  status: 'success' | 'error';
  data?: IoTDBQueryData;
  error?: string;
}

export interface IoTDBClient {
  query: (params: IoTDBQueryParams, headers?: RequestHeaders) => Promise<IoTDBQueryResponse>;
}

/** formatIoTDBDateTime returns a UTC timestamp literal accepted by the IoTDB table model. */
export function formatIoTDBDateTime(date: Date): string {
  return date.toISOString().replace('Z', '+00:00');
}

/** replaceTimeRangePlaceholders interpolates the dashboard time range into a query. */
export function replaceTimeRangePlaceholders(sql: string, start?: string, end?: string): string {
  return sql.replaceAll('{start}', start ?? '{start}').replaceAll('{end}', end ?? '{end}');
}

function isAbsoluteUrl(url: string): boolean {
  return url.startsWith('http://') || url.startsWith('https://');
}

function urlBuilder(datasourceUrl: string): URL {
  if (isAbsoluteUrl(datasourceUrl)) {
    return new URL(datasourceUrl);
  }
  // A relative URL is the Perses proxy path. Resolve it against the page origin, like the other datasource clients.
  return new URL(datasourceUrl, window.location.origin);
}

function endpointUrl(datasourceUrl: string, path: string): URL {
  const base = urlBuilder(datasourceUrl);
  const baseString = base.toString();
  return new URL(path, baseString.endsWith('/') ? baseString : `${baseString}/`);
}

function responseMessage(parsed: unknown, text: string): string {
  if (typeof parsed === 'object' && parsed !== null) {
    const record = parsed as Record<string, unknown>;
    const message = typeof record.message === 'string' ? record.message : undefined;
    if (message !== undefined && message !== '') {
      return message;
    }
  }
  const trimmed = text.trim();
  return trimmed === '' ? 'no response body' : trimmed;
}

function parseResult(parsed: unknown): IoTDBQueryData {
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('IoTDB returned an invalid query result');
  }
  const record = parsed as Record<string, unknown>;
  const columns = record.column_names;
  if (!Array.isArray(columns) || !columns.every((column): column is string => typeof column === 'string')) {
    throw new Error('IoTDB returned an invalid query result: column_names is missing');
  }
  const values = record.values;
  if (!Array.isArray(values) || !values.every((row): row is unknown[] => Array.isArray(row))) {
    throw new Error('IoTDB returned an invalid query result: values is missing');
  }
  const rawTypes = record.data_types;
  const dataTypes = Array.isArray(rawTypes)
    ? rawTypes.map((dataType) => (typeof dataType === 'string' ? dataType : ''))
    : [];
  return {
    columns,
    dataTypes,
    rows: values,
    truncated: values.length >= MAX_ROWS,
  };
}

export async function query(params: IoTDBQueryParams, queryOptions: IoTDBQueryOptions): Promise<IoTDBQueryResponse> {
  const { datasourceUrl, headers, fetch: customFetch } = queryOptions;
  const trimmedQuery = params.query.trim();
  if (trimmedQuery === '') {
    throw new Error('No query provided in params');
  }

  const executedQuery = replaceTimeRangePlaceholders(trimmedQuery, params.start, params.end);
  const requestHeaders = new Headers(headers);
  requestHeaders.set('Content-Type', 'application/json');
  const body: Record<string, unknown> = { sql: executedQuery };
  if (params.database) {
    body.database = params.database;
  }
  body.row_limit = MAX_ROWS;

  const url = endpointUrl(datasourceUrl, QUERY_PATH);
  try {
    const response = await (customFetch ?? fetch)(url.toString(), {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify(body),
      signal: params.signal,
    });
    const text = await response.text();
    let parsed: unknown;
    try {
      parsed = parseJsonPreservingLargeIntegers(text);
    } catch {
      parsed = undefined;
    }

    if (!response.ok) {
      const status = response.statusText ? `${response.status} ${response.statusText}` : String(response.status);
      return { status: 'error', error: `IoTDB returned ${status}: ${responseMessage(parsed, text)}` };
    }
    if (parsed === undefined) {
      throw new Error('IoTDB returned an invalid JSON response');
    }
    if (typeof parsed === 'object' && parsed !== null) {
      const record = parsed as Record<string, unknown>;
      if (record.code !== undefined && record.code !== 200 && record.code !== '200') {
        return {
          status: 'error',
          error: `IoTDB error ${String(record.code)}: ${responseMessage(parsed, text)}`,
        };
      }
    }
    return { status: 'success', data: parseResult(parsed) };
  } catch (error) {
    if (params.signal?.aborted) {
      throw error;
    }
    throw new Error(`IoTDB query failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

export async function healthCheck(queryOptions: IoTDBQueryOptions): Promise<boolean> {
  const { datasourceUrl, headers, fetch: customFetch } = queryOptions;
  try {
    const url = endpointUrl(datasourceUrl, PING_PATH);
    const response = await (customFetch ?? fetch)(url.toString(), { method: 'GET', headers: new Headers(headers) });
    if (!response.ok) {
      return false;
    }
    const parsed = parseJsonPreservingLargeIntegers(await response.text());
    if (typeof parsed !== 'object' || parsed === null) {
      return false;
    }
    const code = (parsed as Record<string, unknown>).code;
    return code === 200 || code === '200';
  } catch {
    return false;
  }
}
