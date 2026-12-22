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

import type { AlertGroup, AlertTableRow } from './alert-table-rows';
import { buildAlertTableRows, buildKeyedAlerts } from './alert-table-rows';

const makeAlert = (id: string, labels: Record<string, string> = { alertname: `Alert-${id}` }): Alert => ({
  id,
  name: labels.alertname ?? `Alert-${id}`,
  state: 'firing',
  labels,
  annotations: {},
  severity: 'critical',
  startsAt: '2024-01-01T00:00:00Z',
  endsAt: '2024-01-01T01:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  receivers: [],
});

const makeGroup = (key: string, alertIds: string[]): AlertGroup => ({
  key,
  alerts: buildKeyedAlerts(alertIds.map((id) => makeAlert(id))),
  summary: { total: alertIds.length, firing: alertIds.length, suppressed: 0, pending: 0 },
});

const NONE = new Set<string>();
const rowKeys = (rows: AlertTableRow[]): string[] => rows.map((row) => row.key);

describe('buildKeyedAlerts', () => {
  it('keys alerts by ID and falls back to their labels', () => {
    const keyed = buildKeyedAlerts([makeAlert('a'), { ...makeAlert('', { alertname: 'NoId' }) }]);
    expect(keyed.map((item) => item.key)).toEqual(['a', '{"alertname":"NoId"}']);
  });

  it('suffixes repeated keys so that every row key is unique', () => {
    const keyed = buildKeyedAlerts([makeAlert('a'), makeAlert('a'), makeAlert('a')]);
    expect(keyed.map((item) => item.key)).toEqual(['a', 'a#1', 'a#2']);
  });
});

describe('buildAlertTableRows', () => {
  it('renders only the header row of collapsed groups', () => {
    const rows = buildAlertTableRows({
      groups: [makeGroup('g1', ['a', 'b']), makeGroup('g2', ['c'])],
      expandedGroupKeys: NONE,
      openDetailsKeys: NONE,
      rawJsonKeys: NONE,
    });
    expect(rowKeys(rows)).toEqual(['group:g1', 'group:g2']);
    expect(rows.every((row) => row.kind === 'group' && !row.expanded)).toBe(true);
  });

  it('inserts the alerts of expanded groups directly after their group header', () => {
    const rows = buildAlertTableRows({
      groups: [makeGroup('g1', ['a', 'b']), makeGroup('g2', ['c'])],
      expandedGroupKeys: new Set(['g2']),
      openDetailsKeys: NONE,
      rawJsonKeys: NONE,
    });
    expect(rowKeys(rows)).toEqual(['group:g1', 'group:g2', 'alert:c']);
    expect(rows[2]).toMatchObject({ kind: 'alert', grouped: true, detailsOpen: false });
  });

  it('inserts a details row after each alert whose details are open', () => {
    const rows = buildAlertTableRows({
      groups: [makeGroup('g1', ['a', 'b'])],
      expandedGroupKeys: new Set(['g1']),
      openDetailsKeys: new Set(['a']),
      rawJsonKeys: NONE,
    });
    expect(rowKeys(rows)).toEqual(['group:g1', 'alert:a', 'details:a', 'alert:b']);
    expect(rows[1]).toMatchObject({ kind: 'alert', detailsOpen: true });
    expect(rows[2]).toMatchObject({ kind: 'details', grouped: true });
  });

  it('marks which open details show the raw JSON', () => {
    const rows = buildAlertTableRows({
      ungroupedAlerts: buildKeyedAlerts([makeAlert('a'), makeAlert('b')]),
      expandedGroupKeys: NONE,
      openDetailsKeys: new Set(['a', 'b']),
      rawJsonKeys: new Set(['b']),
    });
    expect(rows[1]).toMatchObject({ key: 'details:a', showRawJson: false });
    expect(rows[3]).toMatchObject({ key: 'details:b', showRawJson: true });
  });

  it('keeps the details of alerts in collapsed groups out of the rows', () => {
    const rows = buildAlertTableRows({
      groups: [makeGroup('g1', ['a'])],
      expandedGroupKeys: NONE,
      openDetailsKeys: new Set(['a']),
      rawJsonKeys: NONE,
    });
    expect(rowKeys(rows)).toEqual(['group:g1']);
  });

  it('renders flat alert rows when there are no groups', () => {
    const rows = buildAlertTableRows({
      ungroupedAlerts: buildKeyedAlerts([makeAlert('a'), makeAlert('b')]),
      expandedGroupKeys: NONE,
      openDetailsKeys: new Set(['b']),
      rawJsonKeys: NONE,
    });
    expect(rowKeys(rows)).toEqual(['alert:a', 'alert:b', 'details:b']);
    expect(rows[0]).toMatchObject({ kind: 'alert', grouped: false });
  });

  it.each([
    ['grouped', { groups: [] }],
    ['ungrouped', { ungroupedAlerts: [] }],
  ])('returns a single empty row when there is nothing to render (%s)', (_mode, input) => {
    const rows = buildAlertTableRows({ ...input, expandedGroupKeys: NONE, openDetailsKeys: NONE, rawJsonKeys: NONE });
    expect(rows).toEqual([{ kind: 'empty', key: 'empty' }]);
  });
});
