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

import { SnackbarProvider } from '@perses-dev/components';
import type * as PluginSystemModule from '@perses-dev/plugin-system';
import type { PanelData } from '@perses-dev/plugin-system';
import type { Alert, AlertsData } from '@perses-dev/spec';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { VirtuosoMockContext } from 'react-virtuoso';

import type { AlertTableOptions } from './alert-table-model';
import { AlertTablePanel } from './AlertTablePanel';

const mocks = vi.hoisted(() => ({
  createSilence: vi.fn().mockResolvedValue({ silenceID: 'silence-1' }),
}));

vi.mock('@perses-dev/plugin-system', async (importOriginal) => {
  const actual = await importOriginal<typeof PluginSystemModule>();
  const noVariables = {};
  return {
    ...actual,
    useDatasourceClient: vi.fn().mockReturnValue({ data: { createSilence: mocks.createSilence } }),
    useAllVariableValues: vi.fn().mockReturnValue(noVariables),
  };
});

const SPEC: AlertTableOptions = { defaultGroupBy: [] };
const CONTENT_DIMENSIONS = { width: 800, height: 600 };

// jsdom has no layout, so give the virtualized table a viewport large enough to render every test row.
const VIRTUOSO_MOCK = { viewportHeight: 10_000, itemHeight: 40 };

function VirtuosoTestWrapper({ children }: { children: ReactNode }): ReactElement {
  return <VirtuosoMockContext.Provider value={VIRTUOSO_MOCK}>{children}</VirtuosoMockContext.Provider>;
}

const makeAlert = (id: string, overrides: Partial<Alert> = {}): Alert => ({
  id,
  name: `Alert-${id}`,
  state: 'firing',
  labels: { alertname: `Alert-${id}`, severity: 'critical', namespace: 'prod', noisy: 'hide-me' },
  annotations: {
    summary: 'CPU usage is high',
    description: 'Container CPU exceeded 95% for 5m',
    runbook_url: 'https://runbooks.example.com/alert',
    extra_note: 'Check recent deploys',
  },
  severity: 'critical',
  startsAt: '2024-01-01T00:00:00Z',
  endsAt: '2024-01-01T01:00:00Z',
  updatedAt: '2024-01-01T00:05:00Z',
  sourceURL: 'https://prometheus.example.com/graph?g0.expr=up%3D%3D0',
  receivers: ['oncall-team'],
  ...overrides,
});

const makeQueryResults = (alerts: Alert[]): Array<PanelData<AlertsData>> =>
  [{ data: { alerts } }] as unknown as Array<PanelData<AlertsData>>;

const renderPanel = (
  alerts: Alert[],
  spec: AlertTableOptions = SPEC,
  expandAll = true,
  queryClient: QueryClient = new QueryClient(),
): QueryClient => {
  const queryResults = makeQueryResults(alerts);
  render(
    <QueryClientProvider client={queryClient}>
      <SnackbarProvider>
        <AlertTablePanel spec={spec} queryResults={queryResults} contentDimensions={CONTENT_DIMENSIONS} />
      </SnackbarProvider>
    </QueryClientProvider>,
    { wrapper: VirtuosoTestWrapper },
  );
  if (expandAll) {
    const expandAllButton = screen.queryByRole('button', { name: 'Expand all groups' });
    if (expandAllButton) {
      fireEvent.click(expandAllButton);
    }
  }
  return queryClient;
};

describe('AlertTablePanel runbook link', () => {
  it.each([
    'https://runbooks.example.com/alert',
    'http://runbooks.example.com/alert',
    '/runbooks/alert',
    'runbooks/alert',
    '//runbooks.example.com/alert',
  ])('links to %s', (url) => {
    renderPanel([makeAlert('a', { annotations: { runbook_url: url } })]);
    expect(screen.getByRole('link', { name: 'View runbook' })).toHaveAttribute('href', url);
  });

  it.each([
    'file:///etc/passwd',
    '  javascript:alert(1)',
    'mailto:security@example.com',
    'vbscript:msgbox(1)',
    "data:text/html,<script>alert('XSS')</script>",
    "javascript:alert('XSS Attack!')",
  ])('does not link to %s', (url) => {
    renderPanel([makeAlert('a', { annotations: { runbook_url: url } })]);
    expect(screen.queryByRole('link', { name: 'View runbook' })).not.toBeInTheDocument();
  });
});

describe('AlertTablePanel', () => {
  beforeEach(() => {
    mocks.createSilence.mockClear();
  });

  it('renders alerts directly without an Ungrouped header or expand controls when defaultGroupBy is empty', () => {
    renderPanel([makeAlert('a'), makeAlert('b')], { defaultGroupBy: [] }, false);

    expect(screen.getByText('Alert-a')).toBeInTheDocument();
    expect(screen.getByText('Alert-b')).toBeInTheDocument();
    expect(screen.queryByText('Ungrouped')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Expand all groups' })).not.toBeInTheDocument();
    expect(screen.getByText('2 alerts')).toBeInTheDocument();
  });

  it('invalidates both AlertsQuery and SilencesQuery with refetchType all when silencing an alert', async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    renderPanel([makeAlert('a')], { defaultGroupBy: [] }, false, queryClient);

    fireEvent.click(screen.getByRole('button', { name: 'Silence alert' }));
    fireEvent.change(screen.getByLabelText(/Creator/), { target: { value: 'alice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(mocks.createSilence).toHaveBeenCalledTimes(1);
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'AlertsQuery'], refetchType: 'all' });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'SilencesQuery'], refetchType: 'all' });
  });

  it('renders lightweight dot-and-text group summaries for mapped and unmapped columns', () => {
    const alerts = [
      makeAlert('a', { labels: { alertname: 'Alert-a', region: 'eu-west-1', severity: 'critical', env: 'prod' } }),
      makeAlert('b', { labels: { alertname: 'Alert-b', region: 'eu-west-1', severity: 'warning', env: 'staging' } }),
      makeAlert('c', { labels: { alertname: 'Alert-c', region: 'eu-west-1', severity: 'info', env: 'dev' } }),
    ];
    const spec: AlertTableOptions = {
      defaultGroupBy: ['region'],
      columns: [{ name: 'severity' }, { name: 'env' }],
      labelColorMappings: [{ labelKey: 'severity', mode: 'severity' }],
    };

    renderPanel(alerts, spec, false);

    // Collapse the single auto-expanded group so only the group summary row is inspected
    userEvent.click(screen.getByRole('button', { name: 'Collapse group region=eu-west-1' }));

    const groupRow = screen.getByText('eu-west-1').closest('tr')!;
    const cells = groupRow.querySelectorAll('td');
    expect(cells[0]).toHaveTextContent('3 firing');
    expect(cells[1]).toHaveTextContent('eu-west-1');
    // Mapped severity column shows first 2 severities in severity order + overflow count
    expect(cells[2]).toHaveTextContent('critical');
    expect(cells[2]).toHaveTextContent('warning');
    expect(cells[2]).toHaveTextContent('+1');
    // Unmapped column with 3+ distinct values collapses to compact count
    expect(cells[3]).toHaveTextContent('3 values');
    // Zero MUI Chips on group rows
    expect(groupRow.querySelectorAll('.MuiChip-root')).toHaveLength(0);
  });
});

describe('AlertTablePanel source action', () => {
  it('renders a View source link when sourceURL is safe', () => {
    renderPanel([makeAlert('a')]);
    const sourceLink = screen.getByRole('link', { name: 'View source' });
    expect(sourceLink).toHaveAttribute('href', 'https://prometheus.example.com/graph?g0.expr=up%3D%3D0');
    expect(sourceLink).toHaveAttribute('target', '_blank');
  });

  it('omits View source link when sourceURL is unsafe', () => {
    renderPanel([makeAlert('a', { sourceURL: 'javascript:alert(1)' })]);
    expect(screen.queryByRole('link', { name: 'View source' })).not.toBeInTheDocument();
  });

  it('omits View source link when source action is disabled', () => {
    renderPanel([makeAlert('a')], { defaultGroupBy: [], allowedActions: ['silence', 'runbook'] });
    expect(screen.queryByRole('link', { name: 'View source' })).not.toBeInTheDocument();
  });
});

describe('AlertTablePanel label visibility', () => {
  it('omits hiddenLabels from the Labels cell', () => {
    renderPanel([makeAlert('a')], { defaultGroupBy: [], hiddenLabels: ['noisy'] });
    expect(screen.getByText('namespace=prod')).toBeInTheDocument();
    expect(screen.queryByText('noisy=hide-me')).not.toBeInTheDocument();
  });

  it('shows only visibleLabels in their order, without hiddenLabels, and keeps all labels in the details', () => {
    const labels = { alertname: 'Alert-a', cluster: 'c1', namespace: 'prod', noisy: 'x', region: 'eu' };
    renderPanel([makeAlert('a', { labels })], {
      defaultGroupBy: [],
      visibleLabels: ['region', 'missing', 'noisy', 'cluster'],
      hiddenLabels: ['noisy'],
    });

    const row = screen.getByText('Alert-a').closest('tr')!;
    const getChips = (): Array<string | null> =>
      [...row.querySelectorAll('.MuiChip-root')].map((chip) => chip.textContent).filter((text) => text?.includes('='));
    expect(getChips()).toEqual(['region=eu', 'cluster=c1']);

    userEvent.click(screen.getByText('Alert-a'));
    expect(screen.getByText('namespace=prod')).toBeInTheDocument();
    expect(screen.getByText('noisy=x')).toBeInTheDocument();
  });

  it('applies visibleLabels to the label summaries of group rows', () => {
    const labels = { alertname: 'HighCPU', team: 'core', tier: 'gold' };
    renderPanel(
      [makeAlert('a', { labels })],
      {
        defaultGroupBy: ['alertname'],
        visibleLabels: ['tier'],
        labelColorMappings: [
          { labelKey: 'team', mode: 'auto' },
          { labelKey: 'tier', mode: 'auto' },
        ],
      },
      false,
    );

    const groupRow = screen.getByRole('button', { name: /^(Collapse|Expand) group / }).closest('tr')!;
    expect(groupRow).toHaveTextContent('tier:');
    expect(groupRow).not.toHaveTextContent('team:');
  });

  it('omits Labels column when showLabels is false and aligns group status and name with table columns', () => {
    const alerts = [
      makeAlert('a', { labels: { alertname: 'HighCPU', severity: 'critical' } }),
      makeAlert('b', { suppressed: true, labels: { alertname: 'HighCPU', severity: 'warning' } }),
    ];
    renderPanel(alerts, { defaultGroupBy: ['alertname'], showLabels: false }, false);

    expect(screen.queryByRole('columnheader', { name: 'Labels' })).not.toBeInTheDocument();
    const groupRow = screen.getByText('HighCPU').closest('tr')!;
    const cells = groupRow.querySelectorAll('td');
    expect(cells[0]).toHaveTextContent('1 firing');
    expect(cells[0]).toHaveTextContent('1 silenced');
    expect(cells[1]).toHaveTextContent('HighCPU');
    expect(groupRow.querySelectorAll('.MuiChip-root')).toHaveLength(0);
  });

  it('formats multi-key group labels and omits grouped labels from child Labels chips while keeping them in details', () => {
    const alerts = [
      makeAlert('a', {
        labels: { alertname: 'Alert-a', region: 'eu-west-1', team: 'payments', cluster: 'prod-1' },
      }),
    ];
    renderPanel(alerts, { defaultGroupBy: ['region', 'team'] }, false);

    // Group row renders muted keys + bold values separated by spaced middle dot
    const groupRow = screen.getByText('eu-west-1').closest('tr')!;
    expect(groupRow).toHaveTextContent('region: eu-west-1 · team: payments');

    // Single group auto-expands: child row omits grouped labels from Labels cell but keeps ungrouped ones
    expect(screen.getByText('cluster=prod-1')).toBeInTheDocument();
    expect(screen.queryByText('region=eu-west-1')).not.toBeInTheDocument();
    expect(screen.queryByText('team=payments')).not.toBeInTheDocument();

    // Expanding alert details still displays all labels including grouped keys
    userEvent.click(screen.getByText('Alert-a'));
    expect(screen.getByText('region=eu-west-1')).toBeInTheDocument();
    expect(screen.getByText('team=payments')).toBeInTheDocument();
  });

  it('handles uniform summaries, partial coverage, empty values, uncolumned label mappings, and status ordering', () => {
    const alerts = [
      makeAlert('a', {
        state: 'pending',
        labels: { alertname: 'Alert-a', region: '', service: 'api', tier: 'gold', noisy: 'x', team: 'core' },
      }),
      makeAlert('b', {
        state: 'resolved',
        labels: { alertname: 'Alert-b', region: '', service: 'api', noisy: 'y', team: 'core' },
      }),
    ];
    renderPanel(
      alerts,
      {
        defaultGroupBy: ['region'],
        columns: [{ name: 'service' }, { name: 'tier' }],
        hiddenLabels: ['noisy'],
        labelColorMappings: [
          { labelKey: 'tier', mode: 'auto' },
          { labelKey: 'team', mode: 'auto' },
          { labelKey: 'noisy', mode: 'auto' },
          { labelKey: 'region', mode: 'auto' },
        ],
      },
      false,
    );

    userEvent.click(screen.getByRole('button', { name: 'Collapse group region=' }));
    const groupRow = screen.getByText('(empty)').closest('tr')!;
    const cells = groupRow.querySelectorAll('td');

    // Status ordering: pending before resolved
    expect(cells[0]).toHaveTextContent('1 pending1 resolved');
    // Missing/empty group value falls back to (empty)
    expect(cells[1]).toHaveTextContent('region: (empty)');
    // Uniform single value across all alerts omits ×2 count
    expect(cells[2]).toHaveTextContent('api');
    expect(cells[2]).not.toHaveTextContent('×');
    // Partial coverage (only 1 of 2 alerts has tier=gold) keeps ×1 count
    expect(cells[3]).toHaveTextContent('gold×1');
    // Labels cell renders uncolumned, non-hidden, non-groupBy mappings prefixed with key
    expect(cells[4]).toHaveTextContent('team:core');
    expect(cells[4]).not.toHaveTextContent('noisy');
  });

  it('handles duplicate alert IDs safely in ungrouped flat mode', () => {
    const alerts = [
      makeAlert('', { name: 'FlatDup', labels: { alertname: 'FlatDup' }, annotations: { summary: 'Copy 1' } }),
      makeAlert('', { name: 'FlatDup', labels: { alertname: 'FlatDup' }, annotations: { summary: 'Copy 2' } }),
    ];
    renderPanel(alerts, { defaultGroupBy: [], deduplication: { mode: 'none' } }, false);

    const expandButtons = screen.getAllByRole('button', { name: 'Expand FlatDup details' });
    expect(expandButtons).toHaveLength(2);
    userEvent.click(expandButtons[0]!);
    expect(screen.getByText('Copy 1')).toBeInTheDocument();
    expect(screen.queryByText('Copy 2')).not.toBeInTheDocument();
  });
});

describe('AlertTablePanel configured data links', () => {
  it('renders resolved links per alert and omits links with missing placeholders', () => {
    const alerts = [
      makeAlert('a', { labels: { alertname: 'Alert-a', pod: 'api-0' } }),
      makeAlert('b', { labels: { alertname: 'Alert-b' } }),
    ];
    renderPanel(alerts, {
      defaultGroupBy: [],
      links: [
        { name: 'Pod Logs', url: 'https://logs.example.com/pods/${labels.pod}', openNewTab: true },
        { name: 'Alert Page', url: 'https://alerts.example.com/${alertname}', openNewTab: false },
        { name: 'Duplicate Source', url: '${sourceURL}', openNewTab: true },
      ],
    });

    // Custom links live inside the unified Actions column menu, not a separate Links column
    expect(screen.queryByRole('columnheader', { name: 'Links' })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();

    const menuButtons = screen.getAllByRole('button', { name: 'Alert links' });
    expect(menuButtons).toHaveLength(2);

    // Open menu on first alert (has pod label -> Pod Logs + Alert Page; Duplicate Source is deduplicated)
    userEvent.click(menuButtons[0]!);
    expect(screen.queryByRole('button', { name: 'Show JSON' })).not.toBeInTheDocument();

    const podLogsItem = screen.getByRole('menuitem', { name: 'Pod Logs' });
    expect(podLogsItem).toHaveAttribute('href', 'https://logs.example.com/pods/api-0');
    expect(podLogsItem).toHaveAttribute('target', '_blank');

    const alertPageItem = screen.getByRole('menuitem', { name: 'Alert Page' });
    expect(alertPageItem).toHaveAttribute('href', 'https://alerts.example.com/Alert-a');
    expect(alertPageItem).not.toHaveAttribute('target');
    expect(screen.queryByRole('menuitem', { name: 'Duplicate Source' })).not.toBeInTheDocument();
  });
});

describe('AlertTablePanel expandable inline details', () => {
  it('expands on alert row click, displays full details, toggles JSON + Copy, and collapses on second click', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const alert = makeAlert('a', {
      suppressed: true,
      suppressedBy: [{ type: 'silence', id: 'sil-123' }],
    });
    renderPanel([alert], {
      defaultGroupBy: [],
      hiddenLabels: ['noisy'],
      links: [{ name: 'Namespace Dashboard', url: 'https://dash.example.com/${labels.namespace}' }],
    });

    userEvent.click(screen.getByText('Alert-a'));

    expect(screen.getByText('CPU usage is high')).toBeInTheDocument();
    expect(screen.getByText('Container CPU exceeded 95% for 5m')).toBeInTheDocument();
    expect(screen.getByText('Check recent deploys')).toBeInTheDocument();
    // runbook_url is deduplicated from Annotations when Runbook is already shown in Links
    expect(screen.queryByRole('link', { name: 'Open runbook_url' })).not.toBeInTheDocument();
    expect(screen.getByText(/Started At:/)).toBeInTheDocument();
    expect(screen.getByText(/Updated At:/)).toBeInTheDocument();
    expect(screen.getByText('oncall-team')).toBeInTheDocument();
    expect(screen.getByText('silence: sil-123')).toBeInTheDocument();
    // Hidden labels are still shown in expanded details
    expect(screen.getByText('noisy=hide-me')).toBeInTheDocument();
    // Links section shows Source, Runbook, and configured custom link
    expect(screen.getByRole('link', { name: 'Source' })).toHaveAttribute(
      'href',
      'https://prometheus.example.com/graph?g0.expr=up%3D%3D0',
    );
    expect(screen.getByRole('link', { name: 'Runbook' })).toHaveAttribute('href', 'https://runbooks.example.com/alert');
    expect(screen.getByRole('link', { name: 'Namespace Dashboard' })).toHaveAttribute(
      'href',
      'https://dash.example.com/prod',
    );

    // Toggle inline Raw JSON and copy JSON
    userEvent.click(screen.getByRole('button', { name: 'Show JSON' }));
    expect(screen.getByText(/"id": "a"/)).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Copy JSON' }));
    expect(writeText).toHaveBeenCalledWith(JSON.stringify(alert, null, 2));

    // Collapse inline details by clicking the row again
    userEvent.click(screen.getByText('Alert-a'));
    expect(screen.queryByText('CPU usage is high')).not.toBeInTheDocument();
  });

  it('allows expanding multiple alert rows simultaneously', () => {
    renderPanel(
      [
        makeAlert('a', { annotations: { summary: 'Summary A' } }),
        makeAlert('b', { annotations: { summary: 'Summary B' } }),
      ],
      { defaultGroupBy: [] },
    );

    userEvent.click(screen.getByText('Alert-a'));
    userEvent.click(screen.getByText('Alert-b'));

    expect(screen.getByText('Summary A')).toBeInTheDocument();
    expect(screen.getByText('Summary B')).toBeInTheDocument();
  });

  it('does not expand details when clicking an action button inside a row', () => {
    renderPanel([makeAlert('a')], { defaultGroupBy: [] });

    userEvent.click(screen.getByRole('button', { name: 'Silence alert' }));
    expect(screen.queryByText('CPU usage is high')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('honors allowedActions in expanded details and deduplicates matching custom links', () => {
    renderPanel([makeAlert('a')], {
      defaultGroupBy: [],
      allowedActions: ['silence'],
      links: [{ name: 'Custom Source', url: '${sourceURL}' }],
    });

    userEvent.click(screen.getByText('Alert-a'));

    // Built-in Source and Runbook are hidden when disabled in allowedActions
    expect(screen.queryByRole('link', { name: 'Source' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Runbook' })).not.toBeInTheDocument();
    // runbook_url still appears under Annotations as a compact icon link when Runbook link is disabled
    expect(screen.getByRole('link', { name: 'Open runbook_url' })).toHaveAttribute(
      'href',
      'https://runbooks.example.com/alert',
    );
    // Custom Source is NOT excluded because built-in source is disabled
    expect(screen.getByRole('link', { name: 'Custom Source' })).toHaveAttribute(
      'href',
      'https://prometheus.example.com/graph?g0.expr=up%3D%3D0',
    );
  });

  it('deduplicates runbook_url from Annotations when replaced by a custom Alert Link', () => {
    renderPanel([makeAlert('a')], {
      defaultGroupBy: [],
      allowedActions: ['silence'],
      links: [{ name: 'Playbook', url: '${annotations.runbook_url}' }],
    });

    userEvent.click(screen.getByText('Alert-a'));

    expect(screen.getByRole('link', { name: 'Playbook' })).toHaveAttribute(
      'href',
      'https://runbooks.example.com/alert',
    );
    expect(screen.queryByRole('link', { name: 'Open runbook_url' })).not.toBeInTheDocument();
  });

  it('preserves expanded groups when sorting or searching alerts', () => {
    const alerts = [
      makeAlert('a', { labels: { alertname: 'Alpha', region: 'eu-west-1', severity: 'warning' } }),
      makeAlert('b', { labels: { alertname: 'Beta', region: 'us-east-1', severity: 'critical' } }),
    ];
    renderPanel(alerts, { defaultGroupBy: ['region'] }, false);

    // Expand all groups
    userEvent.click(screen.getByRole('button', { name: 'Expand all groups' }));
    expect(screen.getByText('Alert-a')).toBeInTheDocument();
    expect(screen.getByText('Alert-b')).toBeInTheDocument();

    // Sort by Alert Name -> groups remain expanded
    userEvent.click(screen.getByRole('button', { name: 'Alert Name' }));
    expect(screen.getByText('Alert-a')).toBeInTheDocument();
    expect(screen.getByText('Alert-b')).toBeInTheDocument();

    // Search for Alpha -> matching group remains expanded
    userEvent.type(screen.getByLabelText('Search alerts'), 'Alpha');
    expect(screen.getByText('Alert-a')).toBeInTheDocument();
    expect(screen.queryByText('Alert-b')).not.toBeInTheDocument();
  });

  it('supports accessible expand/collapse buttons on groups and alert rows and handles duplicate IDs', () => {
    const alerts = [
      makeAlert('', {
        name: 'DupAlert',
        labels: { alertname: 'DupAlert', region: 'eu' },
        annotations: { summary: 'First copy' },
      }),
      makeAlert('', {
        name: 'DupAlert',
        labels: { alertname: 'DupAlert', region: 'eu' },
        annotations: { summary: 'Second copy' },
      }),
    ];
    renderPanel(alerts, { defaultGroupBy: ['region'], deduplication: { mode: 'none' } }, false);

    // Single group auto-expands; collapse and re-expand via accessible chevron button
    const collapseGroupBtn = screen.getByRole('button', { name: 'Collapse group region=eu' });
    expect(collapseGroupBtn).toHaveAttribute('aria-expanded', 'true');
    userEvent.click(collapseGroupBtn);
    expect(screen.queryAllByText('DupAlert')).toHaveLength(0);

    userEvent.click(screen.getByRole('button', { name: 'Expand group region=eu' }));
    const expandRowButtons = screen.getAllByRole('button', { name: 'Expand DupAlert details' });
    expect(expandRowButtons).toHaveLength(2);

    // Expanding first duplicate row only opens first copy, not second
    userEvent.click(expandRowButtons[0]!);
    expect(screen.getByText('First copy')).toBeInTheDocument();
    expect(screen.queryByText('Second copy')).not.toBeInTheDocument();

    // Filtering to an annotation unique to the second duplicate does not transfer expansion from the first
    userEvent.type(screen.getByLabelText('Search alerts'), 'Second copy');
    expect(screen.queryByText('First copy')).not.toBeInTheDocument();
    expect(screen.queryByText('Second copy')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand DupAlert details' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('omits hidden labels from group summary chips even when configured in labelColorMappings', () => {
    const alerts = [
      makeAlert('a', { labels: { alertname: 'HighCPU', severity: 'critical', noisy: 'hide-me', region: 'eu' } }),
      makeAlert('b', { labels: { alertname: 'HighMem', severity: 'warning', noisy: 'hide-me', region: 'us' } }),
    ];
    renderPanel(
      alerts,
      {
        defaultGroupBy: ['region'],
        hiddenLabels: ['noisy'],
        labelColorMappings: [
          { labelKey: 'noisy', mode: 'auto' },
          { labelKey: 'severity', mode: 'severity' },
        ],
      },
      false,
    );

    expect(screen.queryByText(/noisy:/)).not.toBeInTheDocument();
    expect(screen.queryByText('hide-me')).not.toBeInTheDocument();
    expect(screen.getAllByText('severity:').length).toBeGreaterThan(0);
  });

  it('auto-expands a lone new group after alerts transition from non-empty to empty and back', () => {
    const queryClient = new QueryClient();
    const spec: AlertTableOptions = { defaultGroupBy: ['region'] };

    const initialAlerts = [
      makeAlert('a', { labels: { alertname: 'Alpha', region: 'eu-west-1' } }),
      makeAlert('b', { labels: { alertname: 'Beta', region: 'us-east-1' } }),
    ];

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <AlertTablePanel
            spec={spec}
            queryResults={makeQueryResults(initialAlerts)}
            contentDimensions={CONTENT_DIMENSIONS}
          />
        </SnackbarProvider>
      </QueryClientProvider>,
      { wrapper: VirtuosoTestWrapper },
    );

    // Two groups start collapsed
    expect(screen.queryByText('Alert-a')).not.toBeInTheDocument();

    // All alerts resolve -> empty state
    rerender(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <AlertTablePanel spec={spec} queryResults={makeQueryResults([])} contentDimensions={CONTENT_DIMENSIONS} />
        </SnackbarProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByText('No alerts to display')).toBeInTheDocument();

    // A single new alert arrives in a different group -> lone group auto-expands
    const newAlerts = [makeAlert('c', { labels: { alertname: 'Gamma', region: 'ap-south-1' } })];
    rerender(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <AlertTablePanel
            spec={spec}
            queryResults={makeQueryResults(newAlerts)}
            contentDimensions={CONTENT_DIMENSIONS}
          />
        </SnackbarProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText('Alert-c')).toBeInTheDocument();
  });

  it('updates relative elapsed duration while alert details remain expanded', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2024-01-01T00:05:00Z'));
      renderPanel([makeAlert('a', { startsAt: '2024-01-01T00:00:00Z' })], { defaultGroupBy: [] }, false);

      fireEvent.click(screen.getByText('Alert-a'));
      expect(screen.getByText(/\(5m ago\)/)).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.getByText(/\(6m ago\)/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

const makeAlerts = (count: number): Alert[] =>
  Array.from({ length: count }, (_, i) => {
    const id = String(i).padStart(4, '0');
    return makeAlert(id, { labels: { alertname: `Alert-${id}`, severity: 'critical' } });
  });

const SMALL_VIEWPORT_MOCK = { viewportHeight: 400, itemHeight: 40 };

function SmallViewportWrapper({ children }: { children: ReactNode }): ReactElement {
  return <VirtuosoMockContext.Provider value={SMALL_VIEWPORT_MOCK}>{children}</VirtuosoMockContext.Provider>;
}

describe('AlertTablePanel virtualization', () => {
  it('mounts only the rows within the viewport of a large flat table', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SnackbarProvider>
          <AlertTablePanel
            spec={{ defaultGroupBy: [] }}
            queryResults={makeQueryResults(makeAlerts(1000))}
            contentDimensions={CONTENT_DIMENSIONS}
          />
        </SnackbarProvider>
      </QueryClientProvider>,
      { wrapper: SmallViewportWrapper },
    );

    expect(screen.getByText('1000 alerts')).toBeInTheDocument();
    expect(screen.getByText('Alert-0000')).toBeInTheDocument();
    expect(screen.queryByText('Alert-0999')).not.toBeInTheDocument();
    const mountedAlertRows = screen.getAllByRole('button', { name: /^Expand Alert-\d+ details$/ });
    expect(mountedAlertRows.length).toBeGreaterThan(0);
    expect(mountedAlertRows.length).toBeLessThan(100);
  });

  it('keeps alert details open when sorting moves the alert to another row', () => {
    renderPanel(
      [
        makeAlert('a', { labels: { alertname: 'Alert-a' }, annotations: { summary: 'Summary A' } }),
        makeAlert('b', { labels: { alertname: 'Alert-b' }, annotations: { summary: 'Summary B' } }),
      ],
      { defaultGroupBy: [] },
    );

    userEvent.click(screen.getByText('Alert-a'));
    expect(screen.getByText('Summary A')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Alert Name' }));
    userEvent.click(screen.getByRole('button', { name: 'Alert Name' }));

    const rowTexts = screen.getAllByRole('row').map((row) => row.textContent ?? '');
    const alertARow = rowTexts.findIndex((text) => text.includes('Alert-a') && !text.includes('Summary A'));
    expect(alertARow).toBeGreaterThan(rowTexts.findIndex((text) => text.includes('Alert-b')));
    expect(screen.getByText('Summary A')).toBeInTheDocument();
    expect(screen.queryByText('Summary B')).not.toBeInTheDocument();
  });

  it('keeps the raw JSON shown when the details row is unmounted and mounted again', () => {
    renderPanel([makeAlert('a'), makeAlert('b')], { defaultGroupBy: [] });

    userEvent.click(screen.getByText('Alert-a'));
    userEvent.click(screen.getByRole('button', { name: 'Show JSON' }));

    // Filtering unmounts the row like scrolling it out of view does; jsdom has no layout to scroll.
    const search = screen.getByRole('textbox', { name: 'Search alerts' });
    fireEvent.change(search, { target: { value: 'no-such-alert' } });
    expect(screen.queryByRole('button', { name: 'Hide JSON' })).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Hide JSON' })).toBeInTheDocument();

    // Closing the details hides the raw JSON again.
    userEvent.click(screen.getByText('Alert-a'));
    userEvent.click(screen.getByText('Alert-a'));
    expect(screen.getByRole('button', { name: 'Show JSON' })).toBeInTheDocument();
  });
});
