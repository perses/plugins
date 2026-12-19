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
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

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

const makeAlert = (id: string, runbookUrl: string, extraLabels: Record<string, string> = {}): Alert => ({
  id,
  name: `Alert-${id}`,
  state: 'firing',
  labels: { alertname: `Alert-${id}`, ...extraLabels },
  annotations: { runbook_url: runbookUrl },
  severity: 'critical',
  startsAt: '2024-01-01T00:00:00Z',
  endsAt: '2024-01-01T01:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  receivers: [],
});

const renderPanel = (runbookUrl: string): void => {
  const queryResults = [{ data: { alerts: [makeAlert('a', runbookUrl)] } }] as unknown as Array<PanelData<AlertsData>>;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SnackbarProvider>
        <AlertTablePanel spec={SPEC} queryResults={queryResults} contentDimensions={CONTENT_DIMENSIONS} />
      </SnackbarProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Expand all groups' }));
};

describe('AlertTablePanel runbook link', () => {
  it.each([
    'https://runbooks.example.com/alert',
    'http://runbooks.example.com/alert',
    '/runbooks/alert',
    'runbooks/alert',
    '//runbooks.example.com/alert',
  ])('links to %s', (url) => {
    renderPanel(url);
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
    renderPanel(url);
    expect(screen.queryByRole('link', { name: 'View runbook' })).not.toBeInTheDocument();
  });
});

describe('AlertTablePanel', () => {
  beforeEach(() => {
    mocks.createSilence.mockClear();
  });

  it('auto-expands alerts on initial render when defaultGroupBy is empty', () => {
    const queryResults = [{ data: { alerts: [makeAlert('a', ''), makeAlert('b', '')] } }] as unknown as Array<
      PanelData<AlertsData>
    >;

    render(
      <QueryClientProvider client={new QueryClient()}>
        <SnackbarProvider>
          <AlertTablePanel
            spec={{ defaultGroupBy: [] }}
            queryResults={queryResults}
            contentDimensions={CONTENT_DIMENSIONS}
          />
        </SnackbarProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText('Alert-a')).toBeInTheDocument();
    expect(screen.getByText('Alert-b')).toBeInTheDocument();
  });

  it('invalidates both AlertsQuery and SilencesQuery with refetchType all when silencing an alert', async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const queryResults = [{ data: { alerts: [makeAlert('a', '')] } }] as unknown as Array<PanelData<AlertsData>>;

    render(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <AlertTablePanel
            spec={{ defaultGroupBy: [] }}
            queryResults={queryResults}
            contentDimensions={CONTENT_DIMENSIONS}
          />
        </SnackbarProvider>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Silence alert' }));
    fireEvent.change(screen.getByLabelText(/Creator/), { target: { value: 'alice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(mocks.createSilence).toHaveBeenCalledTimes(1);
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'AlertsQuery'], refetchType: 'all' });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'SilencesQuery'], refetchType: 'all' });
  });

  it('wraps group row summary chips for mapped and unmapped columns', () => {
    const queryResults = [
      {
        data: {
          alerts: [
            makeAlert('a', '', { severity: 'critical', env: 'prod' }),
            makeAlert('b', '', { severity: 'warning', env: 'staging' }),
          ],
        },
      },
    ] as unknown as Array<PanelData<AlertsData>>;
    const spec: AlertTableOptions = {
      defaultGroupBy: [],
      columns: [{ name: 'severity' }, { name: 'env' }],
      labelColorMappings: [{ labelKey: 'severity', mode: 'severity' }],
    };

    render(
      <QueryClientProvider client={new QueryClient()}>
        <SnackbarProvider>
          <AlertTablePanel spec={spec} queryResults={queryResults} contentDimensions={CONTENT_DIMENSIONS} />
        </SnackbarProvider>
      </QueryClientProvider>,
    );

    const mappedChipStack = screen.getByText('1 critical').closest('.MuiStack-root');
    const unmappedChipStack = screen.getByText('1 prod').closest('.MuiStack-root');

    expect(mappedChipStack).toHaveStyle({ flexWrap: 'wrap' });
    expect(unmappedChipStack).toHaveStyle({ flexWrap: 'wrap' });
  });
});
