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
import type { QueryDefinition } from '@perses-dev/spec';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { useCallback } from 'react';

import { AlertManagerSilencesExplorer } from './AlertManagerSilencesExplorer';

const mocks = vi.hoisted(() => ({
  data: {} as { queries?: QueryDefinition[] },
  setData: vi.fn(),
  refresh: vi.fn(),
  createSilence: vi.fn().mockResolvedValue({ silenceID: 'silence-1' }),
}));

vi.mock('@perses-dev/explore', () => ({
  useExplorerManagerContext: (): unknown => ({ data: mocks.data, setData: mocks.setData }),
}));

vi.mock('@perses-dev/dashboards', () => ({
  Panel: (): null => null,
}));

vi.mock('@perses-dev/plugin-system', async (importOriginal) => {
  const actual = await importOriginal<typeof PluginSystemModule>();
  return {
    ...actual,
    useTimeRange: (): unknown => ({ refresh: mocks.refresh }),
    useDatasourceClient: (): unknown => ({ data: { createSilence: mocks.createSilence } }),
    DataQueriesProvider: ({ children }: { children: ReactNode }): ReactNode => children,
    MultiQueryEditor: MultiQueryEditorMock,
  };
});

function makeQuery(spec: Record<string, unknown>): QueryDefinition {
  return {
    kind: 'SilencesQuery',
    spec: { plugin: { kind: 'AlertManagerSilencesQuery', spec } },
  };
}

// Stand-in for the query editor: "Edit" changes the queries, "Run Query" runs them.
function MultiQueryEditorMock({
  onChange,
  onQueryRun,
}: {
  onChange: (queries: QueryDefinition[]) => void;
  onQueryRun: () => void;
}): ReactElement {
  const handleEdit = useCallback(() => onChange([makeQuery({ filters: ['alertname="Watchdog"'] })]), [onChange]);
  return (
    <>
      <button onClick={handleEdit}>Edit</button>
      <button onClick={onQueryRun}>Run Query</button>
    </>
  );
}

function renderExplorer(queryClient = new QueryClient()): QueryClient {
  render(
    <QueryClientProvider client={queryClient}>
      <SnackbarProvider>
        <AlertManagerSilencesExplorer />
      </SnackbarProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe('AlertManagerSilencesExplorer', () => {
  beforeEach(() => {
    mocks.setData.mockClear();
    mocks.refresh.mockClear();
    mocks.createSilence.mockClear();
  });

  it('refreshes the queries when Run Query is clicked again', () => {
    // A structurally equal copy, as when the explore state is read back from the URL.
    mocks.data = { queries: [makeQuery({ filters: [] })] };
    renderExplorer();

    fireEvent.click(screen.getByRole('button', { name: 'Run Query' }));

    expect(mocks.setData).toHaveBeenCalledWith({ queries: [makeQuery({ filters: [] })] });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it('does not refresh when Run Query submits changed queries', () => {
    mocks.data = { queries: [makeQuery({ filters: [] })] };
    renderExplorer();

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run Query' }));

    expect(mocks.setData).toHaveBeenCalledWith({ queries: [makeQuery({ filters: ['alertname="Watchdog"'] })] });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('invalidates both SilencesQuery and AlertsQuery with refetchType all when creating a silence', async () => {
    mocks.data = { queries: [makeQuery({ filters: [] })] };
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    renderExplorer(queryClient);

    fireEvent.click(screen.getByRole('button', { name: 'Create Silence' }));
    fireEvent.change(screen.getByLabelText('Label name'), { target: { value: 'alertname' } });
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'Watchdog' } });
    fireEvent.change(screen.getByLabelText(/Creator/), { target: { value: 'alice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(mocks.createSilence).toHaveBeenCalledTimes(1);
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'SilencesQuery'], refetchType: 'all' });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['query', 'AlertsQuery'], refetchType: 'all' });
  });
});
