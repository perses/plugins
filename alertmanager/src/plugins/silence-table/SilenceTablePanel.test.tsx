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
import type { Silence, SilencesData } from '@perses-dev/spec';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { SilenceTableOptions } from './silence-table-model';
import { SilenceTablePanel } from './SilenceTablePanel';

const mocks = vi.hoisted(() => ({
  createSilence: vi.fn().mockResolvedValue({ silenceID: 'new-silence-1' }),
  deleteSilence: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@perses-dev/plugin-system', async (importOriginal) => {
  const actual = await importOriginal<typeof PluginSystemModule>();
  return {
    ...actual,
    useDatasourceClient: vi.fn().mockReturnValue({
      data: {
        createSilence: mocks.createSilence,
        deleteSilence: mocks.deleteSilence,
      },
    }),
  };
});

const CONTENT_DIMENSIONS = { width: 800, height: 600 };

const makeSilence = (id: string, overrides: Partial<Silence> = {}): Silence => ({
  id,
  state: 'active',
  matchers: [{ name: 'alertname', value: `Alert-${id}`, isEqual: true, isRegex: false }],
  startsAt: '2024-01-01T00:00:00Z',
  endsAt: '2024-01-01T02:00:00Z',
  createdBy: 'alice',
  comment: `Comment for ${id}`,
  updatedAt: '2024-01-01T00:00:00Z',
  ...overrides,
});

function renderPanel(
  silences: Silence[],
  spec: SilenceTableOptions = {},
  queryClient: QueryClient = new QueryClient(),
): QueryClient {
  const queryResults = [{ data: { silences } }] as unknown as Array<PanelData<SilencesData>>;
  render(
    <QueryClientProvider client={queryClient}>
      <SnackbarProvider>
        <SilenceTablePanel spec={spec} queryResults={queryResults} contentDimensions={CONTENT_DIMENSIONS} />
      </SnackbarProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe('SilenceTablePanel', () => {
  beforeEach(() => {
    mocks.createSilence.mockClear();
    mocks.deleteSilence.mockClear();
  });

  it('invalidates both AlertsQuery and SilencesQuery with refetchType all when expiring a silence', async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderPanel([makeSilence('silence-1')], {}, queryClient);

    fireEvent.click(screen.getByRole('button', { name: 'Expire silence' }));
    fireEvent.click(screen.getByRole('button', { name: 'Expire' }));

    await waitFor(() => {
      expect(mocks.deleteSilence).toHaveBeenCalledWith('silence-1');
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'AlertsQuery'], refetchType: 'all' });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'SilencesQuery'], refetchType: 'all' });
  });

  it('filters silences by status using the Status selector', () => {
    const silences = [
      makeSilence('s1', { state: 'active', comment: 'Active maintenance' }),
      makeSilence('s2', { state: 'pending', comment: 'Scheduled window' }),
      makeSilence('s3', { state: 'expired', comment: 'Old silence' }),
    ];

    renderPanel(silences);

    expect(screen.getByText('Active maintenance')).toBeInTheDocument();
    expect(screen.getByText('Scheduled window')).toBeInTheDocument();
    expect(screen.getByText('Old silence')).toBeInTheDocument();

    // Filter to Pending
    userEvent.click(screen.getByRole('combobox', { name: 'Status' }));
    userEvent.click(screen.getByRole('option', { name: 'Pending' }));

    expect(screen.queryByText('Active maintenance')).not.toBeInTheDocument();
    expect(screen.getByText('Scheduled window')).toBeInTheDocument();
    expect(screen.queryByText('Old silence')).not.toBeInTheDocument();

    // Filter to Expired
    userEvent.click(screen.getByRole('combobox', { name: 'Status' }));
    userEvent.click(screen.getByRole('option', { name: 'Expired' }));

    expect(screen.queryByText('Scheduled window')).not.toBeInTheDocument();
    expect(screen.getByText('Old silence')).toBeInTheDocument();

    // Back to All
    userEvent.click(screen.getByRole('combobox', { name: 'Status' }));
    userEvent.click(screen.getByRole('option', { name: 'All' }));

    expect(screen.getByText('Active maintenance')).toBeInTheDocument();
    expect(screen.getByText('Scheduled window')).toBeInTheDocument();
    expect(screen.getByText('Old silence')).toBeInTheDocument();
  });

  it('opens SilenceForm via Create Silence button, submits, and invalidates alert and silence queries', async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    renderPanel([makeSilence('s1')], { allowedActions: ['expire', 'create'] }, queryClient);

    userEvent.click(screen.getByRole('button', { name: 'Create Silence' }));

    const dialog = screen.getByRole('dialog');
    userEvent.type(within(dialog).getByLabelText('Label name'), 'alertname');
    userEvent.type(within(dialog).getByLabelText('Value'), 'HighMemory');
    userEvent.type(within(dialog).getByLabelText(/Creator/), 'ops-user');
    userEvent.type(within(dialog).getByLabelText('Comment'), 'Planned upgrade');

    userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(mocks.createSilence).toHaveBeenCalledTimes(1);
    });
    expect(mocks.createSilence).toHaveBeenCalledWith(
      expect.objectContaining({
        createdBy: 'ops-user',
        comment: 'Planned upgrade',
        matchers: [{ name: 'alertname', value: 'HighMemory', isEqual: true, isRegex: false }],
      }),
    );
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'AlertsQuery'], refetchType: 'all' });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'SilencesQuery'], refetchType: 'all' });
  });

  it('hides Create Silence button by default for backward compatibility when allowedActions is omitted', () => {
    renderPanel([makeSilence('s1')]);
    expect(screen.queryByRole('button', { name: 'Create Silence' })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
  });

  it('shows Create Silence button in empty state when create action is allowed', () => {
    renderPanel([], { allowedActions: ['create'] });

    expect(screen.getByText('No silences to display')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Create Silence' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('hides Create Silence button when create action is not allowed', () => {
    renderPanel([makeSilence('s1')], { allowedActions: ['expire'] });
    expect(screen.queryByRole('button', { name: 'Create Silence' })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
  });

  it('omits Actions column when only create action is allowed', () => {
    renderPanel([makeSilence('s1')], { allowedActions: ['create'] });
    expect(screen.getByRole('button', { name: 'Create Silence' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
  });

  it('preserves SilenceForm input if silences transition from empty to non-empty while dialog is open', () => {
    const queryClient = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <SilenceTablePanel
            spec={{ allowedActions: ['expire', 'create'] }}
            queryResults={[{ data: { silences: [] } }] as unknown as Array<PanelData<SilencesData>>}
            contentDimensions={CONTENT_DIMENSIONS}
          />
        </SnackbarProvider>
      </QueryClientProvider>,
    );

    userEvent.click(screen.getByRole('button', { name: 'Create Silence' }));
    const dialog = screen.getByRole('dialog');
    userEvent.type(within(dialog).getByLabelText(/Creator/), 'alice');

    rerender(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <SilenceTablePanel
            spec={{ allowedActions: ['expire', 'create'] }}
            queryResults={[{ data: { silences: [makeSilence('s1')] } }] as unknown as Array<PanelData<SilencesData>>}
            contentDimensions={CONTENT_DIMENSIONS}
          />
        </SnackbarProvider>
      </QueryClientProvider>,
    );

    expect(within(screen.getByRole('dialog')).getByLabelText(/Creator/)).toHaveValue('alice');
  });
});
