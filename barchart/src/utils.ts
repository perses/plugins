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

import type { SortOption, VariableStateMap } from '@perses-dev/components';
import { replaceVariablesInUrl } from '@perses-dev/components';
import type { Link, URLLink } from '@perses-dev/spec';

import type { ColorOverride } from './bar-chart-model';
import { DEFAULT_SORT } from './bar-chart-model';
import type { BarChartData } from './BarChartBase';

/** A category anchor is a data link with a URL. Header links stay in the panel menu. */
export function isDataLink(link: Link): link is URLLink {
  return link.placement === 'data' && typeof link.url === 'string' && link.url.length > 0;
}

const fieldLabelPattern = /\$\{__field\.labels\.([A-Za-z_][A-Za-z0-9_]*)\}/g;
const fieldParamPattern = /[?&]([^=&]+)=([^&#]*\$\{__field\.labels\.[^}]+\}[^&#]*)/g;
const variableValuePattern = /^\$(?<bare>\w+)$|^\$\{(?<braced>\w+)(?::[^}]+)?\}$/;
const allSentinel = '$__all';

export function fieldLinkParams(template: string): string[] {
  return [...template.matchAll(fieldParamPattern)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));
}

// PluginProvider rewrites $__all to customAllValue and sets that field only for All.
function isAllValue(state: VariableStateMap[string] | undefined): boolean {
  const value = state?.value;
  if (value === allSentinel || (Array.isArray(value) && value.length === 1 && value[0] === allSentinel)) {
    return true;
  }
  return state?.customAllValue !== undefined && value === state.customAllValue;
}

// barLinkHref fills dashboard variables, then ${__field.labels.<name>} from the series.
// All stays $__all so the next dashboard still selects its All option.
// Field placeholders are held aside so the URL interpolator does not percent-encode them.
export function barLinkHref(
  template: string,
  labels: Record<string, string>,
  variables: VariableStateMap,
  renderVariables = true,
): string {
  const fieldValues: string[] = [];
  let source = template.replace(fieldLabelPattern, (_match, name: string) => {
    const token = `__PERSES_FIELD_${fieldValues.length}__`;
    fieldValues.push(encodeURIComponent(labels[name] ?? ''));
    return token;
  });
  if (renderVariables) {
    const names = Object.keys(variables).toSorted((a, b) => b.length - a.length);
    for (const name of names) {
      if (!isAllValue(variables[name])) {
        continue;
      }
      source = source.replace(new RegExp(String.raw`\$${name}\b|\$\{${name}(?::[^}]+)?\}`, 'g'), allSentinel);
    }
  }
  const withVars = renderVariables ? replaceVariablesInUrl(source, variables) : source;
  return withVars
    .replace(/__PERSES_FIELD_(\d+)__/g, (_match, index: string) => fieldValues[Number(index)] ?? '')
    .replace(/%24/g, '$');
}

// variableBindings maps a var-* parameter to the dashboard variable written in the template.
function variableBindings(template: string): Map<string, string> {
  const query = template.split('#')[0]?.split('?')[1] ?? '';
  const keys = new Map<string, string>();
  for (const part of query.split('&')) {
    const eq = part.indexOf('=');
    if (eq <= 0) {
      continue;
    }
    const key = part.slice(0, eq);
    if (!key.startsWith('var-')) {
      continue;
    }
    const name = variableValuePattern.exec(part.slice(eq + 1));
    const variable = name?.groups?.bare ?? name?.groups?.braced;
    if (variable !== undefined) {
      keys.set(key, variable);
    }
  }
  return keys;
}

// withQuery edits the query string and keeps the fragment.
// An absolute link keeps its origin. A relative link keeps the text before ? or #.
function withQuery(url: string, edit: (params: URLSearchParams) => void): string {
  const isHttp = /^https?:\/\//i.test(url);
  const isProtocolRelative = url.startsWith('//');
  let base: URL;
  try {
    const parseInput = isProtocolRelative ? `http:${url}` : url;
    base = new URL(parseInput, isHttp || isProtocolRelative ? undefined : 'http://perses.local');
  } catch {
    return url;
  }
  edit(base.searchParams);
  const search = base.search.replace(/%24/g, '$');
  if (isHttp) {
    return `${base.origin}${base.pathname}${search}${base.hash}`;
  }
  if (isProtocolRelative) {
    return `//${base.host}${base.pathname}${search}${base.hash}`;
  }
  const queryAt = url.indexOf('?');
  const hashAt = url.indexOf('#');
  let prefixEnd = url.length;
  if (queryAt >= 0) {
    prefixEnd = queryAt;
  } else if (hashAt >= 0) {
    prefixEnd = hashAt;
  }
  return `${url.slice(0, prefixEnd)}${search}${base.hash}`;
}

// withLiveDashboardVars copies the address bar onto a template variable.
// A same-name parameter that interpolated to .* falls back to $__all. keepKeys are field-label params.
export function withLiveDashboardVars(
  url: string,
  search: string,
  keepKeys: readonly string[] = [],
  template = '',
): string {
  const current = new URLSearchParams(search);
  const binding = variableBindings(template);
  return withQuery(url, (params) => {
    for (const key of new Set(params.keys())) {
      if (!key.startsWith('var-') || keepKeys.includes(key)) {
        continue;
      }
      const name = binding.get(key);
      if (name === undefined) {
        continue;
      }
      const sameVariable = key === `var-${name}`;
      const live = current.get(sameVariable ? key : `var-${name}`);
      if (live !== null) {
        params.set(key, live);
        continue;
      }
      if (sameVariable && params.get(key) === '.*') {
        params.set(key, allSentinel);
      }
    }
  });
}

// withLocationTime keeps the current dashboard range on an in-app link.
export function withLocationTime(url: string, search: string): string {
  const current = new URLSearchParams(search);
  return withQuery(url, (params) => {
    for (const key of ['start', 'end', 'tz']) {
      const value = current.get(key);
      if (value && !params.has(key)) {
        params.set(key, value);
      }
    }
  });
}

export function calculatePercentages(data: BarChartData[]): BarChartData[] {
  const sum = data.reduce((accumulator, { value }) => accumulator + (value ?? 0), 0);
  return data.map((seriesData) => {
    const percentage = ((seriesData.value ?? 0) / sum) * 100;
    return {
      ...seriesData,
      value: percentage,
    };
  });
}

export function sortSeriesData(data: BarChartData[], sortOrder: SortOption = DEFAULT_SORT): BarChartData[] {
  if (sortOrder === 'asc') {
    // sort in ascending order by value
    return data.toSorted((a, b) => {
      if (a.value === null) {
        return 1;
      }
      if (b.value === null) {
        return -1;
      }
      if (a.value === b.value) {
        return 0;
      }
      return a.value < b.value ? 1 : -1;
    });
  } else {
    // sort in descending order by value
    return data.toSorted((a, b) => {
      if (a.value === null) {
        return -1;
      }
      if (b.value === null) {
        return 1;
      }
      if (a.value === b.value) {
        return 0;
      }
      return a.value < b.value ? -1 : 1;
    });
  }
}

/**
 * Returns the color of the first override whose regex matches the given name.
 * Invalid regex patterns are skipped. Returns undefined if no override matches.
 */
export function getOverrideColor(name: string, overrides?: ColorOverride[]): string | undefined {
  if (!overrides) return undefined;
  for (const override of overrides) {
    if (override.regex === '') {
      continue;
    }
    try {
      if (new RegExp(override.regex).test(name)) {
        return override.color;
      }
    } catch {
      // ignore invalid regex patterns
    }
  }
  return undefined;
}
