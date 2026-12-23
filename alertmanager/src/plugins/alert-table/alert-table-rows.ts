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

import type { Alert } from '@perses-dev/spec';

import type { GroupSummary } from './alert-table-model';

/** An alert paired with a row identity that stays stable across sorting, filtering, and refreshes. */
export interface KeyedAlert {
  alert: Alert;
  key: string;
}

export interface AlertGroup {
  key: string;
  alerts: KeyedAlert[];
  summary: GroupSummary;
}

export interface AlertTableGroupRow {
  kind: 'group';
  key: string;
  group: AlertGroup;
  expanded: boolean;
}

export interface AlertTableAlertRow {
  kind: 'alert';
  key: string;
  item: KeyedAlert;
  grouped: boolean;
  detailsOpen: boolean;
}

export interface AlertTableDetailsRow {
  kind: 'details';
  key: string;
  item: KeyedAlert;
  grouped: boolean;
  showRawJson: boolean;
}

export interface AlertTableEmptyRow {
  kind: 'empty';
  key: string;
}

/**
 * One rendered `<tr>` of the AlertTable body. The table is virtualized, so the grouped/expanded tree is flattened
 * into a list in which every entry maps to exactly one table row.
 */
export type AlertTableRow = AlertTableGroupRow | AlertTableAlertRow | AlertTableDetailsRow | AlertTableEmptyRow;

export interface BuildAlertTableRowsOptions {
  /** Groups to render, in display order. Takes precedence over `ungroupedAlerts` when defined. */
  groups?: AlertGroup[];
  /** Alerts to render as flat rows, in display order, when the table is not grouped. */
  ungroupedAlerts?: KeyedAlert[];
  expandedGroupKeys: ReadonlySet<string>;
  openDetailsKeys: ReadonlySet<string>;
  /** Alerts whose open details also show the raw JSON. */
  rawJsonKeys: ReadonlySet<string>;
}

const EMPTY_ROW: AlertTableEmptyRow = { kind: 'empty', key: 'empty' };

/**
 * Assigns each alert a stable row key. Alerts without an ID fall back to their label set; repeated keys get an
 * occurrence suffix so that every row key stays unique.
 */
export function buildKeyedAlerts(alerts: Alert[]): KeyedAlert[] {
  const counts = new Map<string, number>();
  return alerts.map((alert) => {
    const baseKey = alert.id || JSON.stringify(alert.labels);
    const occurrence = counts.get(baseKey) ?? 0;
    counts.set(baseKey, occurrence + 1);
    return {
      alert,
      key: occurrence === 0 ? baseKey : `${baseKey}#${occurrence}`,
    };
  });
}

function pushAlertRows(
  rows: AlertTableRow[],
  item: KeyedAlert,
  grouped: boolean,
  openDetailsKeys: ReadonlySet<string>,
  rawJsonKeys: ReadonlySet<string>,
): void {
  const detailsOpen = openDetailsKeys.has(item.key);
  rows.push({ kind: 'alert', key: `alert:${item.key}`, item, grouped, detailsOpen });
  if (detailsOpen) {
    rows.push({ kind: 'details', key: `details:${item.key}`, item, grouped, showRawJson: rawJsonKeys.has(item.key) });
  }
}

/**
 * Flattens groups, expanded alerts, and open alert details into the ordered list of rows rendered by the table.
 * Collapsed groups contribute only their header row; closed alerts contribute no details row.
 */
export function buildAlertTableRows({
  groups,
  ungroupedAlerts = [],
  expandedGroupKeys,
  openDetailsKeys,
  rawJsonKeys,
}: BuildAlertTableRowsOptions): AlertTableRow[] {
  const rows: AlertTableRow[] = [];

  if (groups) {
    for (const group of groups) {
      const expanded = expandedGroupKeys.has(group.key);
      rows.push({ kind: 'group', key: `group:${group.key}`, group, expanded });
      if (expanded) {
        for (const item of group.alerts) {
          pushAlertRows(rows, item, true, openDetailsKeys, rawJsonKeys);
        }
      }
    }
  } else {
    for (const item of ungroupedAlerts) {
      pushAlertRows(rows, item, false, openDetailsKeys, rawJsonKeys);
    }
  }

  return rows.length > 0 ? rows : [EMPTY_ROW];
}
