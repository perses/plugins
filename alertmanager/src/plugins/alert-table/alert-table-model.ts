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

import type { VariableStateMap } from '@perses-dev/plugin-system';
import { replaceVariablesInString } from '@perses-dev/plugin-system';
import type { Alert } from '@perses-dev/spec';

import { getEffectiveStatus, SORT_COL_ALERTNAME, SORT_COL_STATUS } from './alert-table-sorting';

/**
 * Configuration for how alerts should be deduplicated across datasources.
 */
export interface AlertDeduplicationConfig {
  mode: 'none' | 'fingerprint' | 'labels';
  labels?: string[];
}

export interface DeduplicationResult {
  alerts: Alert[];
  duplicateCounts: Map<Alert, number>;
}

export type AlertAction = 'silence' | 'runbook' | 'source';

export const ALL_ALERT_ACTIONS: AlertAction[] = ['silence', 'runbook', 'source'];

export interface AlertLink {
  name: string;
  url: string;
  openNewTab?: boolean;
}

export interface ResolvedAlertLink {
  name: string;
  url: string;
  openNewTab: boolean;
}

export interface LabelColorOverride {
  value: string;
  isRegex: boolean;
  color: string;
}

export interface LabelColorMapping {
  labelKey: string;
  mode: 'auto' | 'severity' | 'manual';
  overrides?: LabelColorOverride[];
}

export type SortDirection = 'asc' | 'desc';

export type ColumnSortMode = 'alphabetical' | 'numeric' | 'severity' | 'status';

export interface ColumnDefinition {
  name: string;
  header?: string;
  enableSorting?: boolean;
  sort?: SortDirection;
  sortMode?: ColumnSortMode;
}

/**
 * Options for the AlertTable panel plugin.
 */
export interface AlertTableOptions {
  defaultGroupBy?: string[];
  columns?: ColumnDefinition[];
  deduplication?: AlertDeduplicationConfig;
  allowedActions?: AlertAction[];
  runbookAnnotationKey?: string;
  labelColorMappings?: LabelColorMapping[];
  showLabels?: boolean;
  visibleLabels?: string[];
  hiddenLabels?: string[];
  links?: AlertLink[];
}

/**
 * Selects the label keys to display in the Labels column. When `visibleLabels` is not empty, only its keys are
 * selected, in its order. Keys in any of the `excluded` sets are never selected.
 */
export function selectLabelKeys(
  labelKeys: string[],
  visibleLabels: string[],
  ...excluded: Array<ReadonlySet<string>>
): string[] {
  const candidates = visibleLabels.length > 0 ? visibleLabels.filter((key) => labelKeys.includes(key)) : labelKeys;
  return candidates.filter((key) => !excluded.some((keys) => keys.has(key)));
}

/**
 * Summary of alert counts by state within a group.
 */
export interface GroupSummary {
  total: number;
  firing: number;
  suppressed: number;
  pending: number;
  labelCounts?: Record<string, Record<string, number>>;
}

/**
 * Deduplicate alerts based on the configured deduplication mode.
 * - 'fingerprint' (default): Uses the alert's fingerprint field.
 * - 'labels': Uses a combination of specified label values, or the fingerprint when no label is specified.
 */
export function deduplicateAlerts(alerts: Alert[], config: AlertDeduplicationConfig): DeduplicationResult {
  if (alerts.length === 0 || config.mode === 'none') return { alerts, duplicateCounts: new Map() };

  const seen = new Map<string, Alert>();
  const counts = new Map<string, number>();
  const result: Alert[] = [];

  for (const alert of alerts) {
    let key: string;
    if (config.mode === 'labels' && config.labels?.length) {
      key = config.labels.map((l) => `${l}=${alert.labels[l] ?? ''}`).join(',');
    } else if (alert.id) {
      key = alert.id;
    } else {
      key = JSON.stringify(alert.labels);
    }

    if (!seen.has(key)) {
      seen.set(key, alert);
      counts.set(key, 1);
      result.push(alert);
    } else {
      counts.set(key, (counts.get(key) ?? 1) + 1);
    }
  }

  const duplicateCounts = new Map<Alert, number>();
  for (const [key, alert] of seen) {
    const count = counts.get(key) ?? 1;
    if (count > 1) {
      duplicateCounts.set(alert, count);
    }
  }

  return { alerts: result, duplicateCounts };
}

/**
 * Whether a value resolves to an http(s) URL, the only kind the panel links to.
 * Relative URLs resolve against the current page, so they keep working in embedded mode.
 */
export function isSafeUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const base = typeof window !== 'undefined' ? window.location.href : 'http://localhost';
    const { protocol } = new URL(trimmed, base);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Whether a runbook annotation resolves to an http(s) URL, the only kind the panel links to.
 * Relative URLs resolve against the current page, so they keep working in embedded mode.
 */
export function isSafeRunbookUrl(value: string): boolean {
  return isSafeUrl(value);
}

const ALERT_LINK_PLACEHOLDER_RE = /\$\{(sourceURL|alertname|labels\.([^}]*)|annotations\.([^}]*))\}/g;

/**
 * Strip alert-specific placeholders (`${sourceURL}`, `${alertname}`, `${labels.*}`,
 * `${annotations.*}`) before extracting dashboard variables with `parseVariables`.
 */
export function stripAlertLinkPlaceholders(template: string): string {
  return template.replace(ALERT_LINK_PLACEHOLDER_RE, ' ');
}

export function normalizeUrlForComparison(url: string): string {
  const trimmed = url.trim();
  try {
    const base = typeof window !== 'undefined' ? window.location.href : 'http://localhost';
    return new URL(trimmed, base).href;
  } catch {
    return trimmed;
  }
}

function getAlertPlaceholderValue(
  alert: Alert,
  token: string,
  labelKey: string | undefined,
  annotationKey: string | undefined,
): string | undefined {
  if (token === 'sourceURL') {
    return alert.sourceURL;
  }
  if (token === 'alertname') {
    return alert.name;
  }
  if (labelKey !== undefined) {
    if (!labelKey || !Object.hasOwn(alert.labels, labelKey)) return undefined;
    return alert.labels[labelKey];
  }
  if (annotationKey !== undefined) {
    if (!annotationKey || !alert.annotations || !Object.hasOwn(alert.annotations, annotationKey)) return undefined;
    return alert.annotations[annotationKey];
  }
  return undefined;
}

function encodePathPlaceholder(value: string): string {
  return value.split('/').map(encodeURIComponent).join('/');
}

/**
 * Interpolate alert fields and dashboard variables in a configured alert link.
 *
 * Supported alert placeholders:
 * - `${sourceURL}` → `alert.sourceURL`
 * - `${alertname}` → `alert.name`
 * - `${labels.<key>}` → `alert.labels[key]`
 * - `${annotations.<key>}` → `alert.annotations?.[key]`
 *
 * Dashboard `$variables` are expanded only on literal template segments so alert data
 * containing `$` is never double-interpolated.
 *
 * When a placeholder is embedded inside a larger URL template (rather than being the entire
 * template or a leading absolute http(s) URL), query/fragment values are encoded with
 * `encodeURIComponent` and path values are segment-encoded so `/` separators remain intact
 * while `?`, `#`, `&`, and spaces are encoded.
 *
 * Returns `undefined` when any referenced alert placeholder is missing/empty on the alert
 * or when the resolved URL is not a safe http(s) URL.
 */
export function resolveAlertLink(
  link: AlertLink,
  alert: Alert,
  variableState: VariableStateMap = {},
): ResolvedAlertLink | undefined {
  const trimmedTemplate = (link.url ?? '').trim();
  if (!trimmedTemplate) return undefined;

  let resolvedUrl = '';
  let lastIndex = 0;
  let missing = false;

  for (const match of trimmedTemplate.matchAll(ALERT_LINK_PLACEHOLDER_RE)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) {
      resolvedUrl += replaceVariablesInString(trimmedTemplate.slice(lastIndex, matchIndex), variableState);
    }

    const [fullMatch, token, labelKey, annotationKey] = match;
    const rawValue = getAlertPlaceholderValue(alert, token ?? '', labelKey, annotationKey);
    const trimmedValue = rawValue?.trim() ?? '';
    if (!trimmedValue) {
      missing = true;
      break;
    }

    if (fullMatch === trimmedTemplate) {
      resolvedUrl += trimmedValue;
    } else if (matchIndex === 0 && /^https?:\/\//i.test(trimmedValue)) {
      resolvedUrl += trimmedValue;
    } else if (matchIndex === 0 && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmedValue)) {
      missing = true;
      break;
    } else if (resolvedUrl.includes('?') || resolvedUrl.includes('#')) {
      resolvedUrl += encodeURIComponent(rawValue!);
    } else {
      resolvedUrl += encodePathPlaceholder(rawValue!);
    }

    lastIndex = matchIndex + fullMatch.length;
  }

  if (missing) return undefined;

  if (lastIndex < trimmedTemplate.length) {
    resolvedUrl += replaceVariablesInString(trimmedTemplate.slice(lastIndex), variableState);
  }

  resolvedUrl = resolvedUrl.trim();
  // Prevent a relative path template (e.g. `/${labels.path}`) from becoming a protocol-relative external URL (`//evil.com`)
  if (trimmedTemplate.startsWith('/') && !trimmedTemplate.startsWith('//') && resolvedUrl.startsWith('//')) {
    return undefined;
  }
  if (!isSafeUrl(resolvedUrl)) return undefined;

  let rawName = '';
  if (link.name) {
    let nameLastIndex = 0;
    for (const match of link.name.matchAll(ALERT_LINK_PLACEHOLDER_RE)) {
      const matchIndex = match.index ?? 0;
      if (matchIndex > nameLastIndex) {
        rawName += replaceVariablesInString(link.name.slice(nameLastIndex, matchIndex), variableState);
      }
      const [, token, labelKey, annotationKey] = match;
      rawName += getAlertPlaceholderValue(alert, token ?? '', labelKey, annotationKey) ?? '';
      nameLastIndex = matchIndex + match[0].length;
    }
    if (nameLastIndex < link.name.length) {
      rawName += replaceVariablesInString(link.name.slice(nameLastIndex), variableState);
    }
    rawName = rawName.trim();
  }

  return {
    name: rawName || resolvedUrl,
    url: resolvedUrl,
    openNewTab: link.openNewTab ?? true,
  };
}

/**
 * Resolve all configured links for an alert, deduplicating resolved destinations against
 * excluded URLs (such as enabled built-in runbook/source actions) and earlier custom links.
 */
export function resolveAlertLinks(
  links: AlertLink[],
  alert: Alert,
  variableState: VariableStateMap = {},
  excludedUrls: string[] = [],
): ResolvedAlertLink[] {
  if (links.length === 0) return [];

  const seenUrls = new Set<string>(excludedUrls.map(normalizeUrlForComparison));
  const resolvedItems: ResolvedAlertLink[] = [];

  for (const link of links) {
    const resolved = resolveAlertLink(link, alert, variableState);
    if (!resolved) continue;
    const normalized = normalizeUrlForComparison(resolved.url);
    if (seenUrls.has(normalized)) continue;
    seenUrls.add(normalized);
    resolvedItems.push(resolved);
  }

  return resolvedItems;
}

/**
 * Extract all unique label keys from a list of alerts.
 */
export function extractLabelKeys(alerts: Alert[]): string[] {
  const keys = new Set<string>();
  for (const alert of alerts) {
    for (const key of Object.keys(alert.labels)) {
      keys.add(key);
    }
  }
  return Array.from(keys).toSorted();
}

/**
 * Build a group key string from an alert's labels and the specified group-by labels.
 */
export function getGroupKey(alert: Alert, groupBy: string[]): string {
  return groupBy.map((label) => `${label}=${alert.labels[label] ?? ''}`).join(',');
}

/**
 * Compute a summary of alert counts by state for a group of alerts.
 */
export function getGroupSummary(alerts: Alert[], labelKeys?: string[]): GroupSummary {
  const summary: GroupSummary = { total: 0, firing: 0, suppressed: 0, pending: 0 };
  const labelCounts: Record<string, Record<string, number>> = {};

  labelCounts[SORT_COL_STATUS] = {};
  labelCounts[SORT_COL_ALERTNAME] = {};

  if (labelKeys) {
    for (const key of labelKeys) {
      labelCounts[key] = {};
    }
  }

  for (const alert of alerts) {
    summary.total++;
    if (alert.suppressed) {
      summary.suppressed++;
    } else {
      switch (alert.state) {
        case 'firing':
          summary.firing++;
          break;
        case 'pending':
          summary.pending++;
          break;
      }
    }

    const status = getEffectiveStatus(alert);
    labelCounts[SORT_COL_STATUS]![status] = (labelCounts[SORT_COL_STATUS]![status] ?? 0) + 1;

    if (alert.name) {
      labelCounts[SORT_COL_ALERTNAME]![alert.name] = (labelCounts[SORT_COL_ALERTNAME]![alert.name] ?? 0) + 1;
    }

    if (labelKeys) {
      for (const key of labelKeys) {
        const labelValue = alert.labels[key];
        if (labelValue !== undefined) {
          const counts = labelCounts[key];
          if (counts) {
            counts[labelValue] = (counts[labelValue] ?? 0) + 1;
          }
        }
      }
    }
  }

  summary.labelCounts = labelCounts;

  return summary;
}
