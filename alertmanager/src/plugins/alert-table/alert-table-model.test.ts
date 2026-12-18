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
import type { Alert } from '@perses-dev/spec';

import {
  deduplicateAlerts,
  extractLabelKeys,
  getGroupKey,
  getGroupSummary,
  isSafeUrl,
  resolveAlertLink,
  resolveAlertLinks,
} from './alert-table-model';

const makeAlert = (overrides: Partial<Alert> = {}): Alert => ({
  id: 'abc123',
  name: 'TestAlert',
  state: 'firing',
  labels: { alertname: 'TestAlert', severity: 'critical' },
  annotations: {},
  severity: 'critical',
  startsAt: '2024-01-01T00:00:00Z',
  endsAt: '2024-01-01T01:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  receivers: [],
  ...overrides,
});

describe('deduplicateAlerts', () => {
  it('deduplicates alerts with the same fingerprint', () => {
    const alerts: Alert[] = [
      makeAlert({ id: 'fp1', labels: { alertname: 'A', severity: 'critical' } }),
      makeAlert({ id: 'fp1', labels: { alertname: 'A', severity: 'critical' } }),
      makeAlert({ id: 'fp2', labels: { alertname: 'B', severity: 'warning' } }),
    ];

    const result = deduplicateAlerts(alerts, { mode: 'fingerprint' });
    expect(result.alerts).toHaveLength(2);
  });

  it('deduplicates by specified labels', () => {
    const alerts: Alert[] = [
      makeAlert({ id: 'fp1', labels: { alertname: 'A', severity: 'critical', instance: 'a' } }),
      makeAlert({ id: 'fp2', labels: { alertname: 'A', severity: 'critical', instance: 'b' } }),
      makeAlert({ id: 'fp3', labels: { alertname: 'B', severity: 'warning', instance: 'a' } }),
    ];

    const result = deduplicateAlerts(alerts, { mode: 'labels', labels: ['alertname', 'severity'] });
    expect(result.alerts).toHaveLength(2);
  });

  it('returns all alerts when all fingerprints are unique', () => {
    const alerts: Alert[] = [makeAlert({ id: 'fp1' }), makeAlert({ id: 'fp2' }), makeAlert({ id: 'fp3' })];

    const result = deduplicateAlerts(alerts, { mode: 'fingerprint' });
    expect(result.alerts).toHaveLength(3);
    expect(result.duplicateCounts.size).toBe(0);
  });

  it('returns empty result for empty input', () => {
    const result = deduplicateAlerts([], { mode: 'fingerprint' });
    expect(result.alerts).toEqual([]);
    expect(result.duplicateCounts.size).toBe(0);
  });

  it('deduplicates alerts with same fingerprint by falling back to labels', () => {
    const alerts: Alert[] = [
      makeAlert({ id: '', labels: { alertname: 'A', severity: 'critical' } }),
      makeAlert({ id: '', labels: { alertname: 'B', severity: 'warning' } }),
    ];

    const result = deduplicateAlerts(alerts, { mode: 'fingerprint' });
    expect(result.alerts).toHaveLength(2);
  });

  it('deduplicates alerts with identical labels when fingerprints are empty', () => {
    const alerts: Alert[] = [
      makeAlert({ id: '', labels: { alertname: 'A', severity: 'critical' } }),
      makeAlert({ id: '', labels: { alertname: 'A', severity: 'critical' } }),
    ];

    const result = deduplicateAlerts(alerts, { mode: 'fingerprint' });
    expect(result.alerts).toHaveLength(1);
  });

  it('tracks duplicate counts per alert', () => {
    const alerts: Alert[] = [
      makeAlert({ id: 'fp1' }),
      makeAlert({ id: 'fp1' }),
      makeAlert({ id: 'fp1' }),
      makeAlert({ id: 'fp2' }),
    ];

    const result = deduplicateAlerts(alerts, { mode: 'fingerprint' });
    expect(result.alerts).toHaveLength(2);
    expect(result.duplicateCounts.get(result.alerts[0]!)).toBe(3);
    expect(result.duplicateCounts.has(result.alerts[1]!)).toBe(false);
  });

  it('deduplicates by fingerprint when the labels mode has an empty labels list', () => {
    const alerts: Alert[] = [
      makeAlert({ id: 'fp1', labels: { alertname: 'A' } }),
      makeAlert({ id: 'fp1', labels: { alertname: 'A' } }),
      makeAlert({ id: 'fp2', labels: { alertname: 'B' } }),
    ];

    const result = deduplicateAlerts(alerts, { mode: 'labels', labels: [] });
    expect(result.alerts).toHaveLength(2);
    expect(result.duplicateCounts.get(result.alerts[0]!)).toBe(2);
  });
});

describe('extractLabelKeys', () => {
  it('extracts all unique label keys from alerts', () => {
    const alerts: Alert[] = [
      makeAlert({ labels: { alertname: 'A', severity: 'critical' } }),
      makeAlert({ labels: { alertname: 'B', instance: 'server-1' } }),
    ];

    const keys = extractLabelKeys(alerts);
    expect(keys).toEqual(expect.arrayContaining(['alertname', 'severity', 'instance']));
    expect(keys).toHaveLength(3);
  });

  it('returns empty array for empty alerts', () => {
    expect(extractLabelKeys([])).toEqual([]);
  });
});

describe('getGroupKey', () => {
  it('builds group key from specified labels', () => {
    const alert = makeAlert({ labels: { alertname: 'HighMemory', severity: 'critical', instance: 'a' } });
    const key = getGroupKey(alert, ['alertname', 'severity']);
    expect(key).toBe('alertname=HighMemory,severity=critical');
  });

  it('uses empty string for missing labels', () => {
    const alert = makeAlert({ labels: { alertname: 'Test' } });
    const key = getGroupKey(alert, ['alertname', 'missing']);
    expect(key).toBe('alertname=Test,missing=');
  });

  it('returns empty string for no group-by labels', () => {
    const alert = makeAlert();
    const key = getGroupKey(alert, []);
    expect(key).toBe('');
  });
});

describe('getGroupSummary', () => {
  it('counts alerts by state', () => {
    const alerts: Alert[] = [
      makeAlert({ state: 'firing' }),
      makeAlert({ state: 'firing' }),
      makeAlert({ state: 'firing', suppressed: true }),
      makeAlert({ state: 'pending' }),
    ];

    const summary = getGroupSummary(alerts);
    expect(summary.total).toBe(4);
    expect(summary.firing).toBe(2);
    expect(summary.suppressed).toBe(1);
    expect(summary.pending).toBe(1);
  });

  it('handles empty group', () => {
    const summary = getGroupSummary([]);
    expect(summary.total).toBe(0);
    expect(summary.firing).toBe(0);
    expect(summary.suppressed).toBe(0);
    expect(summary.pending).toBe(0);
  });

  it('computes labelCounts when labelKeys are provided', () => {
    const alerts: Alert[] = [
      makeAlert({
        state: 'firing',
        labels: { alertname: 'A', severity: 'critical' },
      }),
      makeAlert({
        state: 'firing',
        labels: { alertname: 'B', severity: 'warning' },
      }),
      makeAlert({
        state: 'firing',
        suppressed: true,
        labels: { alertname: 'A', severity: 'critical' },
      }),
    ];

    const summary = getGroupSummary(alerts, ['severity']);
    expect(summary.total).toBe(3);
    expect(summary.firing).toBe(2);
    expect(summary.suppressed).toBe(1);
    expect(summary.labelCounts?.['severity']).toEqual({ critical: 2, warning: 1 });
  });
});

describe('isSafeUrl', () => {
  it.each([
    'https://example.com/alerts',
    'http://example.com/alerts',
    '/relative/path',
    'relative/path',
    '//example.com/alerts',
  ])('accepts safe URL %s', (url) => {
    expect(isSafeUrl(url)).toBe(true);
  });

  it.each([
    '',
    '   ',
    'javascript:alert(1)',
    '  javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'mailto:user@example.com',
  ])('rejects unsafe or empty URL %s', (url) => {
    expect(isSafeUrl(url)).toBe(false);
  });
});

describe('resolveAlertLink', () => {
  const fullAlert = makeAlert({
    name: 'HighCPU',
    sourceURL: 'https://prometheus.example.com/graph?g0.expr=up%3D%3D0',
    labels: {
      alertname: 'HighCPU',
      namespace: 'production',
      pod: 'api-0',
      'app.kubernetes.io/name': 'orders',
    },
    annotations: {
      summary: 'High CPU usage',
      ticket_id: 'INC-42',
      bad_url: 'javascript:alert(1)',
    },
  });

  it('interpolates labels, annotations, alertname, sourceURL, and dashboard variables', () => {
    const variableState: VariableStateMap = {
      cluster: { value: 'eu-west-1', loading: false },
    };

    const resolved = resolveAlertLink(
      {
        name: 'Logs for ${labels.pod} ($cluster)',
        url: 'https://logs.example.com/$cluster/${labels.namespace}/${labels.pod}?alert=${alertname}&ticket=${annotations.ticket_id}&app=${labels.app.kubernetes.io/name}',
      },
      fullAlert,
      variableState,
    );

    expect(resolved).toEqual({
      name: 'Logs for api-0 (eu-west-1)',
      url: 'https://logs.example.com/eu-west-1/production/api-0?alert=HighCPU&ticket=INC-42&app=orders',
      openNewTab: true,
    });
  });

  it('interpolates ${sourceURL} directly and preserves openNewTab: false', () => {
    const resolved = resolveAlertLink({ name: 'Prometheus', url: '${sourceURL}', openNewTab: false }, fullAlert, {});

    expect(resolved).toEqual({
      name: 'Prometheus',
      url: 'https://prometheus.example.com/graph?g0.expr=up%3D%3D0',
      openNewTab: false,
    });
  });

  it('falls back to resolved URL when link name is empty', () => {
    const resolved = resolveAlertLink({ name: '', url: 'https://example.com/${alertname}' }, fullAlert, {});
    expect(resolved).toEqual({
      name: 'https://example.com/HighCPU',
      url: 'https://example.com/HighCPU',
      openNewTab: true,
    });
  });

  it('returns undefined when referenced ${sourceURL} is missing', () => {
    const alertWithoutSource = makeAlert({ sourceURL: undefined });
    expect(resolveAlertLink({ name: 'Source', url: '${sourceURL}' }, alertWithoutSource, {})).toBeUndefined();
  });

  it('returns undefined when referenced ${labels.<key>} is missing or empty', () => {
    expect(
      resolveAlertLink({ name: 'Pod', url: 'https://example.com/${labels.missing}' }, fullAlert, {}),
    ).toBeUndefined();

    const alertWithEmptyLabel = makeAlert({ labels: { alertname: 'HighCPU', pod: '' } });
    expect(
      resolveAlertLink({ name: 'Pod', url: 'https://example.com/${labels.pod}' }, alertWithEmptyLabel, {}),
    ).toBeUndefined();
  });

  it('returns undefined when referenced ${annotations.<key>} is missing or empty', () => {
    expect(
      resolveAlertLink({ name: 'Ticket', url: 'https://tickets.example.com/${annotations.missing}' }, fullAlert, {}),
    ).toBeUndefined();

    const alertWithEmptyAnnotation = makeAlert({ annotations: { ticket_id: '' } });
    expect(
      resolveAlertLink(
        { name: 'Ticket', url: 'https://tickets.example.com/${annotations.ticket_id}' },
        alertWithEmptyAnnotation,
        {},
      ),
    ).toBeUndefined();
  });

  it('rejects unsafe resolved URLs such as javascript:', () => {
    expect(resolveAlertLink({ name: 'Bad', url: 'javascript:alert(${alertname})' }, fullAlert, {})).toBeUndefined();
    expect(resolveAlertLink({ name: 'Bad Annotation', url: '${annotations.bad_url}' }, fullAlert, {})).toBeUndefined();
  });

  it('returns undefined when link URL is empty or whitespace', () => {
    expect(resolveAlertLink({ name: 'Empty', url: '   ' }, fullAlert, {})).toBeUndefined();
  });

  it('URI-encodes query placeholders while preserving path slashes and full-URL placeholders', () => {
    const alertWithSpaces = makeAlert({
      name: 'High CPU & Memory',
      labels: {
        alertname: 'High CPU & Memory',
        pod: 'api 0/1',
        playbook_path: 'docs/support/playbook/high cpu',
      },
      annotations: { runbook_url: 'https://runbooks.example.com/a/b?x=1&y=2' },
    });

    expect(
      resolveAlertLink(
        { name: 'Logs', url: 'https://logs.example.com/?alert=${alertname}&pod=${labels.pod}' },
        alertWithSpaces,
        {},
      ),
    ).toEqual({
      name: 'Logs',
      url: 'https://logs.example.com/?alert=High%20CPU%20%26%20Memory&pod=api%200%2F1',
      openNewTab: true,
    });

    expect(
      resolveAlertLink(
        { name: 'Playbook Path', url: 'https://ops.example.com/${labels.playbook_path}' },
        alertWithSpaces,
        {},
      ),
    ).toEqual({
      name: 'Playbook Path',
      url: 'https://ops.example.com/docs/support/playbook/high%20cpu',
      openNewTab: true,
    });

    expect(resolveAlertLink({ name: 'Runbook', url: '${annotations.runbook_url}' }, alertWithSpaces, {})).toEqual({
      name: 'Runbook',
      url: 'https://runbooks.example.com/a/b?x=1&y=2',
      openNewTab: true,
    });
  });

  it('prevents query/fragment injection in path placeholders, encodes ${sourceURL} inside query strings, and avoids double variable interpolation', () => {
    const variableState: VariableStateMap = {
      cluster: { value: 'eu-west-1', loading: false },
    };
    const trickyAlert = makeAlert({
      name: 'App#1?x=2',
      sourceURL: 'https://prom.example.com/graph?g0.expr=up{cluster="$cluster"}&g0.tab=1',
      labels: {
        alertname: 'App#1?x=2',
        path: '/evil.com/phish',
        blank: '   ',
        varLike: '$cluster',
      },
    });

    // Path placeholder encodes ? and # while preserving /
    expect(
      resolveAlertLink(
        { name: 'Logs', url: 'https://logs.example.com/alerts/${alertname}?env=$cluster' },
        trickyAlert,
        variableState,
      ),
    ).toEqual({
      name: 'Logs',
      url: 'https://logs.example.com/alerts/App%231%3Fx%3D2?env=eu-west-1',
      openNewTab: true,
    });

    // ${sourceURL} inside a query string is URI-encoded and its internal $cluster is not double-interpolated
    expect(
      resolveAlertLink(
        { name: 'Ticket', url: 'https://tickets.example.com/new?source=${sourceURL}' },
        trickyAlert,
        variableState,
      ),
    ).toEqual({
      name: 'Ticket',
      url: `https://tickets.example.com/new?source=${encodeURIComponent(trickyAlert.sourceURL!)}`,
      openNewTab: true,
    });

    // Standalone ${sourceURL} is not double-interpolated with dashboard variables
    expect(resolveAlertLink({ name: 'Prom', url: '${sourceURL}' }, trickyAlert, variableState)).toEqual({
      name: 'Prom',
      url: 'https://prom.example.com/graph?g0.expr=up{cluster="$cluster"}&g0.tab=1',
      openNewTab: true,
    });

    // Relative path template cannot turn into protocol-relative //evil.com
    expect(resolveAlertLink({ name: 'Rel', url: '/${labels.path}' }, trickyAlert, {})).toBeUndefined();

    // Whitespace-only values, prototype keys, and empty keys are rejected
    expect(
      resolveAlertLink({ name: 'Blank', url: 'https://example.com/${labels.blank}' }, trickyAlert, {}),
    ).toBeUndefined();
    expect(
      resolveAlertLink({ name: 'Proto', url: 'https://example.com/${labels.toString}' }, trickyAlert, {}),
    ).toBeUndefined();
    expect(
      resolveAlertLink({ name: 'EmptyKey', url: 'https://example.com/${labels.}' }, trickyAlert, {}),
    ).toBeUndefined();

    // Label value containing $cluster is not expanded by dashboard variables in URL or name
    expect(
      resolveAlertLink(
        { name: 'Label ${labels.varLike}', url: 'https://example.com/?v=${labels.varLike}' },
        trickyAlert,
        variableState,
      ),
    ).toEqual({
      name: 'Label $cluster',
      url: 'https://example.com/?v=%24cluster',
      openNewTab: true,
    });
  });

  it('preserves leading absolute http(s) URL placeholders with suffixes while encoding embedded placeholders and rejecting unsafe schemes', () => {
    const alert = makeAlert({
      sourceURL: 'https://prometheus.example.com/graph?g0.expr=up%3D%3D0',
      labels: { alertname: 'HighCPU', pod: 'api 0', query: 'a&b=c' },
      annotations: {
        runbook_url: 'https://runbooks.example.com/high-cpu',
        base_url: 'https://logs.example.com',
        bad_url: 'javascript:alert(1)',
      },
    });

    expect(resolveAlertLink({ name: 'Graph Tab', url: '${sourceURL}&g0.tab=1' }, alert, {})).toEqual({
      name: 'Graph Tab',
      url: 'https://prometheus.example.com/graph?g0.expr=up%3D%3D0&g0.tab=1',
      openNewTab: true,
    });

    expect(
      resolveAlertLink({ name: 'Troubleshooting', url: '${annotations.runbook_url}#troubleshooting' }, alert, {}),
    ).toEqual({
      name: 'Troubleshooting',
      url: 'https://runbooks.example.com/high-cpu#troubleshooting',
      openNewTab: true,
    });

    expect(
      resolveAlertLink(
        { name: 'Logs', url: '${annotations.base_url}/pods/${labels.pod}?q=${labels.query}' },
        alert,
        {},
      ),
    ).toEqual({
      name: 'Logs',
      url: 'https://logs.example.com/pods/api%200?q=a%26b%3Dc',
      openNewTab: true,
    });

    expect(
      resolveAlertLink({ name: 'Unsafe Leading', url: '${annotations.bad_url}#section' }, alert, {}),
    ).toBeUndefined();
  });
});

describe('resolveAlertLinks', () => {
  const alert = makeAlert({
    name: 'HighCPU',
    sourceURL: 'https://prometheus.example.com/graph?g0.expr=up%3D%3D0',
    labels: { alertname: 'HighCPU', dashboard: 'overview' },
    annotations: { runbook_url: 'https://runbooks.example.com/high-cpu' },
  });

  it('deduplicates links matching excluded built-in URLs and duplicate custom destinations', () => {
    const resolved = resolveAlertLinks(
      [
        { name: 'Prometheus', url: '${sourceURL}' },
        { name: 'Runbook Copy', url: '${annotations.runbook_url}' },
        { name: 'Dashboard', url: 'https://dash.example.com/${labels.dashboard}' },
        { name: 'Dashboard Duplicate', url: 'https://dash.example.com/overview' },
      ],
      alert,
      {},
      ['https://prometheus.example.com/graph?g0.expr=up%3D%3D0', 'https://runbooks.example.com/high-cpu'],
    );

    expect(resolved).toEqual([{ name: 'Dashboard', url: 'https://dash.example.com/overview', openNewTab: true }]);
  });
});
