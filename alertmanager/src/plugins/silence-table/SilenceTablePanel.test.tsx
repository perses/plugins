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
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { SilenceTableOptions } from './silence-table-model';
import { SilenceTablePanel } from './SilenceTablePanel';

const mocks = vi.hoisted(() => ({
  deleteSilence: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@perses-dev/plugin-system', async (importOriginal) => {
  const actual = await importOriginal<typeof PluginSystemModule>();
  return {
    ...actual,
    useDatasourceClient: vi.fn().mockReturnValue({ data: { deleteSilence: mocks.deleteSilence } }),
  };
});

const SPEC: SilenceTableOptions = {};
const CONTENT_DIMENSIONS = { width: 800, height: 600 };

const makeSilence = (id: string): Silence => ({
  id,
  state: 'active',
  matchers: [{ name: 'alertname', value: 'Watchdog', isEqual: true, isRegex: false }],
  startsAt: '2024-01-01T00:00:00Z',
  endsAt: '2024-01-01T01:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  createdBy: 'alice',
  comment: 'Maintenance window',
});

describe('SilenceTablePanel', () => {
  beforeEach(() => {
    mocks.deleteSilence.mockClear();
  });

  it('invalidates both AlertsQuery and SilencesQuery with refetchType all when expiring a silence', async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const queryResults = [{ data: { silences: [makeSilence('silence-1')] } }] as unknown as Array<
      PanelData<SilencesData>
    >;

    render(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <SilenceTablePanel spec={SPEC} queryResults={queryResults} contentDimensions={CONTENT_DIMENSIONS} />
        </SnackbarProvider>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Expire silence' }));
    fireEvent.click(screen.getByRole('button', { name: 'Expire' }));

    await waitFor(() => {
      expect(mocks.deleteSilence).toHaveBeenCalledWith('silence-1');
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'AlertsQuery'], refetchType: 'all' });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'SilencesQuery'], refetchType: 'all' });
  });
});
