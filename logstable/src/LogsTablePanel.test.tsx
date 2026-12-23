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

import {
  ChartsProvider,
  ItemActionsProvider,
  SelectionProvider,
  SnackbarProvider,
  testChartsTheme,
} from '@perses-dev/components';
import { VariableProvider } from '@perses-dev/dashboards';
import { TimeRangeProviderBasic } from '@perses-dev/plugin-system';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';

import { LogsTablePanel } from './LogsTablePanel';
import type { LogsQueryData, LogsTableProps } from './model';
import { MOCK_LOGS_QUERY_DEFINITION, MOCK_LOGS_QUERY_RESULT, MOCK_LOGS_QUERY_RESULTS } from './test/mock-query-results';

// Mock clipboard API
Object.assign(navigator, {
  clipboard: {
    writeText: vi.fn(() => Promise.resolve()),
  },
});

const TEST_LOGS_TABLE_PROPS: Omit<LogsTableProps, 'queryResults'> = {
  contentDimensions: {
    width: 500,
    height: 500,
  },
  spec: {
    showAll: true,
  },
};

describe('LogsTablePanel', () => {
  // Helper to render the panel with some context set
  const renderPanel = (data: LogsQueryData | LogsQueryData[], spec = TEST_LOGS_TABLE_PROPS.spec): void => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SnackbarProvider>
          <TimeRangeProviderBasic initialTimeRange={{ pastDuration: '1m' }}>
            <VariableProvider>
              <SelectionProvider>
                <ItemActionsProvider>
                  <ChartsProvider chartsTheme={testChartsTheme}>
                    <LogsTablePanel
                      {...TEST_LOGS_TABLE_PROPS}
                      spec={spec}
                      queryResults={
                        !Array.isArray(data)
                          ? [{ definition: MOCK_LOGS_QUERY_DEFINITION, data }]
                          : data.map((d) => ({ definition: MOCK_LOGS_QUERY_DEFINITION, data: d }))
                      }
                    />
                  </ChartsProvider>
                </ItemActionsProvider>
              </SelectionProvider>
            </VariableProvider>
          </TimeRangeProviderBasic>
        </SnackbarProvider>
      </QueryClientProvider>,
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render multi values with timestamps', async () => {
    renderPanel(MOCK_LOGS_QUERY_RESULT);
    const items = screen.getByTestId('virtuoso-item-list');

    expect(await items.querySelectorAll('div[data-index]')).toHaveLength(2); // 2 lines
    expect(await screen.findAllByText('2022-10-24T15:31:30.000Z')).toHaveLength(1); // first timestamp appear once per line
    expect(await screen.findAllByText('2022-10-24T15:31:31.000Z')).toHaveLength(1); // second timestamp appear once per line
  });

  it('should include results from multiple queries', async () => {
    renderPanel(MOCK_LOGS_QUERY_RESULTS);
    const items = screen.getAllByTestId(/^log-row-container-/);
    expect(items.length).toBe(2);
  });

  it('should sort by the first configured default sort', () => {
    renderPanel(MOCK_LOGS_QUERY_RESULT, {
      showAll: true,
      columns: [
        { name: 'line', sort: 'asc' },
        { name: 'timestamp', sort: 'desc' },
      ],
    });

    expect(within(screen.getByTestId('log-row-container-0')).getByText('bar')).toBeInTheDocument();
    expect(within(screen.getByTestId('log-row-container-1')).getByText('foo')).toBeInTheDocument();
  });

  it('should let users change the copy format from the copy popover', async () => {
    renderPanel(MOCK_LOGS_QUERY_RESULT);
    fireEvent.mouseDown(screen.getByTestId('log-row-container-0').firstElementChild!, { metaKey: true });
    fireEvent.keyDown(window, { key: 'c', metaKey: true });

    fireEvent.click(await screen.findByRole('button', { name: 'Message' }));

    expect(navigator.clipboard.writeText).toHaveBeenLastCalledWith('foo');
    expect(await screen.findByText('✓ Copied 1 log as', { exact: false })).toBeInTheDocument();
  });

  it('should select multiple rows with Cmd+Click', () => {
    renderPanel(MOCK_LOGS_QUERY_RESULT);
    const items = screen.getByTestId('virtuoso-item-list');
    const firstRow = items.querySelector('[data-log-index="0"] > div')!;
    const secondRow = items.querySelector('[data-log-index="1"] > div')!;

    // Get computed background before selection
    const firstRowInitialBg = window.getComputedStyle(firstRow).backgroundColor;
    const secondRowInitialBg = window.getComputedStyle(secondRow).backgroundColor;

    // Cmd+Click first row
    fireEvent.mouseDown(firstRow, { metaKey: true });

    // Background should change (selected state)
    expect(window.getComputedStyle(firstRow).backgroundColor).not.toBe(firstRowInitialBg);

    // Cmd+Click second row
    fireEvent.mouseDown(secondRow, { metaKey: true });

    // Both should still be selected
    expect(window.getComputedStyle(firstRow).backgroundColor).not.toBe(firstRowInitialBg);
    expect(window.getComputedStyle(secondRow).backgroundColor).not.toBe(secondRowInitialBg);
  });

  it('should copy multiple selected rows with Cmd+C', () => {
    renderPanel(MOCK_LOGS_QUERY_RESULT);
    const items = screen.getByTestId('virtuoso-item-list');
    const firstRow = items.querySelector('[data-log-index="0"] > div')!;
    const secondRow = items.querySelector('[data-log-index="1"] > div')!;

    // Select both rows
    fireEvent.mouseDown(firstRow, { metaKey: true });
    fireEvent.mouseDown(secondRow, { metaKey: true });

    // Copy with onCopy event — fire on the outer container which has the onCopy handler
    const container = items.closest('[class*="MuiBox-root"]')!;
    const mockClipboardData = {
      setData: vi.fn(),
    };
    fireEvent.copy(container, { clipboardData: mockClipboardData });

    // Should have copied both logs
    expect(mockClipboardData.setData).toHaveBeenCalledWith('text/plain', expect.stringMatching(/foo.*bar/s));
  });
});
