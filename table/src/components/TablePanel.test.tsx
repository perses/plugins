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

import { ChartsProvider, ItemActionsProvider, SelectionProvider, testChartsTheme } from '@perses-dev/components';
import type * as PluginSystemModule from '@perses-dev/plugin-system';
import type { PluginLoader, PluginModuleResource, VariableStateMap } from '@perses-dev/plugin-system';
import { dynamicImportPluginLoader, PluginRegistry } from '@perses-dev/plugin-system';
import type { TimeSeriesData } from '@perses-dev/spec';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { VirtuosoMockContext } from 'react-virtuoso';

import type { TableOptions, TimeSeriesTableProps } from '../models';
import { getPaletteColor } from '../models/tag-colors';
import {
  MOCK_MULTI_QUERY_DATA_EMPTY,
  MOCK_MULTI_QUERY_DATA_Q1,
  MOCK_MULTI_QUERY_DATA_Q2,
  MOCK_MULTI_QUERY_DATA_WITH_ZERO,
  MOCK_TIME_SERIES_DATA_MULTIVALUE,
  MOCK_TIME_SERIES_DATA_SINGLEVALUE,
  MOCK_TIME_SERIES_QUERY_DEFINITION,
} from '../test/mock-query-results';
import { TablePanel } from './TablePanel';

/* mock all variables */
const MOCK_VARIABLE_STATE_MAP = vi.hoisted((): VariableStateMap => ({
  myproject: { loading: false, value: 'my_project' },
  __range: { loading: false, value: '1h' },
}));
vi.mock('@perses-dev/plugin-system', async (importOriginal) => ({
  ...(await importOriginal<typeof PluginSystemModule>()),
  // Return a stable reference (like the real hook, which memoizes) so consumers
  // that depend on it in a useMemo/useEffect dependency array don't recompute/rerun on every render.
  useAllVariableValues: (): VariableStateMap => MOCK_VARIABLE_STATE_MAP,
}));

const TEST_TIMEOUT = 15000; // Github Actions is slow
const TEST_TIME_SERIES_TABLE_PROPS: Omit<TimeSeriesTableProps, 'queryResults'> = {
  contentDimensions: {
    width: 500,
    height: 500,
  },
  spec: {},
};

const VIRTUOSO_MOCK_CONTEXT = { viewportHeight: 600, itemHeight: 100 };
function makeData(values: Record<string, number>): TimeSeriesData {
  return {
    timeRange: { start: new Date(1666625535000), end: new Date(1666625535000) },
    stepMs: 24379,
    series: Object.entries(values).map(([namespace, value]) => ({
      name: `namespace="${namespace}"`,
      values: [[1666479357903, value]],
      labels: { namespace },
    })),
  };
}

async function expectFormattedBytes(): Promise<void> {
  expect(await screen.findByRole('cell', { name: /GiB/ })).toBeInTheDocument();
  expect(await screen.findByRole('cell', { name: /MiB/ })).toBeInTheDocument();
  expect(screen.queryByRole('cell', { name: '27487790694' })).not.toBeInTheDocument();
  expect(screen.queryByRole('cell', { name: '150000000' })).not.toBeInTheDocument();
}
// The conditional text color is an inline style on the inner "original-cell" element of the table cell.
async function findCellContent(testId: string): Promise<HTMLElement> {
  const cell = await screen.findByTestId(testId);
  const content = cell.firstElementChild;
  if (!(content instanceof HTMLElement)) {
    throw new Error(`No content element found in cell ${testId}: ${cell.outerHTML}`);
  }
  return content;
}

// Row order follows the query data: ns-a (0), ns-b (150000000), ns-c (27487790694).
async function expectConditionalColors(): Promise<void> {
  expect(await findCellContent('0_value #1')).toHaveStyle({ color: '#12470c' });
  expect(await findCellContent('1_value #1')).toHaveStyle({ color: '#FFCC00' });
  expect(await findCellContent('2_value #1')).toHaveStyle({ color: '#C4162a' });
}

function renderPanel(data: TimeSeriesData, options?: TableOptions): void {
  render(
    <SelectionProvider>
      <ItemActionsProvider>
        <VirtuosoMockContext.Provider value={VIRTUOSO_MOCK_CONTEXT}>
          <ChartsProvider chartsTheme={testChartsTheme}>
            <TablePanel
              {...TEST_TIME_SERIES_TABLE_PROPS}
              spec={options ?? {}}
              queryResults={[{ definition: MOCK_TIME_SERIES_QUERY_DEFINITION, data }]}
            />
          </ChartsProvider>
        </VirtuosoMockContext.Provider>
      </ItemActionsProvider>
    </SelectionProvider>,
  );
}

function makeQueryResults(
  queryData: TimeSeriesData[],
): Array<{ definition: typeof MOCK_TIME_SERIES_QUERY_DEFINITION; data: TimeSeriesData }> {
  return queryData.map((data) => ({ definition: MOCK_TIME_SERIES_QUERY_DEFINITION, data }));
}

// Helper that supports multiple query results (simulates multi-query panels like Memory Quota Table)
function renderMultiQueryPanel(queryData: TimeSeriesData[], options?: TableOptions): void {
  render(
    <SelectionProvider>
      <ItemActionsProvider>
        <VirtuosoMockContext.Provider value={VIRTUOSO_MOCK_CONTEXT}>
          <ChartsProvider chartsTheme={testChartsTheme}>
            <TablePanel
              {...TEST_TIME_SERIES_TABLE_PROPS}
              spec={options ?? {}}
              queryResults={makeQueryResults(queryData)}
            />
          </ChartsProvider>
        </VirtuosoMockContext.Provider>
      </ItemActionsProvider>
    </SelectionProvider>,
  );
}

function renderTablePanel(
  spec: TableOptions,
  queryData: TimeSeriesData[],
): { rerender: (queryData: TimeSeriesData[]) => void } {
  const ui = (data: TimeSeriesData[]): ReactNode => (
    <SelectionProvider>
      <ItemActionsProvider>
        <VirtuosoMockContext.Provider value={VIRTUOSO_MOCK_CONTEXT}>
          <ChartsProvider chartsTheme={testChartsTheme}>
            <TablePanel {...TEST_TIME_SERIES_TABLE_PROPS} spec={spec} queryResults={makeQueryResults(data)} />
          </ChartsProvider>
        </VirtuosoMockContext.Provider>
      </ItemActionsProvider>
    </SelectionProvider>
  );
  const { rerender } = render(ui(queryData));
  return { rerender: (data) => rerender(ui(data)) };
}

describe('TablePanel', () => {
  it(
    'should render time series in table',
    async () => {
      renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE);

      expect(await screen.findAllByRole('columnheader')).toHaveLength(8); // 1 timestamp column +  1 value column + 6 labels columns
      expect(await screen.findByRole('columnheader', { name: 'timestamp' })).toBeInTheDocument();
      expect(await screen.findByRole('columnheader', { name: 'value' })).toBeInTheDocument();
      expect(await screen.findByRole('columnheader', { name: 'device' })).toBeInTheDocument();
      expect(await screen.findByRole('columnheader', { name: 'env' })).toBeInTheDocument();
      expect(await screen.findByRole('columnheader', { name: 'fstype' })).toBeInTheDocument();
      expect(await screen.findByRole('columnheader', { name: 'instance' })).toBeInTheDocument();
      expect(await screen.findByRole('columnheader', { name: 'job' })).toBeInTheDocument();
      expect(await screen.findByRole('columnheader', { name: 'mountpoint' })).toBeInTheDocument();

      expect(await screen.findAllByRole('cell')).toHaveLength(16); // 2 time series with 8 columns
    },
    TEST_TIMEOUT,
  );

  it(
    'should apply column settings',
    async () => {
      renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
        columnSettings: [
          {
            name: 'value',
            header: 'Value',
            headerDescription: 'Timeseries Value',
            dataLink: {
              url: 'https://fakeurl.com/$myproject/$__range',
              title: 'data link',
              openNewTab: true,
            },
          },
          { name: 'device', width: 200 },
          { name: 'env', hide: true },
          { name: 'fstype', enableSorting: true },
        ],
      });

      expect(await screen.findAllByRole('columnheader')).toHaveLength(7); // 1 timestamp column +  1 value column + 6 labels columns - 1 column hidden
      expect(screen.queryByRole('columnheader', { name: 'env' })).not.toBeInTheDocument();

      const valueHeaderCell = await screen.findByRole('columnheader', { name: /Value/i });
      expect(valueHeaderCell).toBeInTheDocument();
      expect(await within(valueHeaderCell).findByLabelText('Timeseries Value')).toBeInTheDocument();
      expect(await screen.findByRole('columnheader', { name: /Value/i })).toBeInTheDocument();
      // TODO: Add this line of test after the @perses-dev\components is updated
      // expect(await screen.getByRole('link', { name: /https:\/\/fakeurl\.com\/\$myproject\/\$__range/ }));

      const fstypeHeaderCell = await screen.findByRole('columnheader', { name: 'fstype' });
      expect(fstypeHeaderCell).toBeInTheDocument();
      expect(await within(fstypeHeaderCell).findByTestId('ArrowDownwardIcon')).toBeInTheDocument();

      expect(await screen.findAllByRole('cell')).toHaveLength(14); // 2 time series with 7 columns
    },
    TEST_TIMEOUT,
  );

  it(
    'should enable sorting on all columns when enableSorting is set in general settings',
    async () => {
      renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
        enableSorting: true,
        // column settings without an explicit enableSorting inherit the general default
        columnSettings: [
          { name: 'value', header: 'Value' },
          { name: 'env', enableSorting: false },
        ],
      });

      const valueHeaderCell = await screen.findByRole('columnheader', { name: /Value/i });
      expect(await within(valueHeaderCell).findByTestId('ArrowDownwardIcon')).toBeInTheDocument();

      const envHeaderCell = await screen.findByRole('columnheader', { name: 'env' });
      expect(within(envHeaderCell).queryByTestId('ArrowDownwardIcon')).not.toBeInTheDocument();
    },
    TEST_TIMEOUT,
  );

  it('should apply transforms', async () => {
    renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
      transforms: [
        {
          kind: 'JoinByColumnValue',
          spec: {
            columns: ['env'],
          },
        },
      ],
    });

    expect(await screen.findAllByRole('cell')).toHaveLength(8); // 1 row of 8 columns (not joined => 16)
    expect(await screen.findByRole('cell', { name: 'demo' })).toBeInTheDocument();
  });

  it('should apply formats', async () => {
    renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
      columnSettings: [
        {
          name: 'value',
          format: {
            unit: 'percent-decimal',
          },
        },
      ],
    });
    expect(await screen.findByRole('cell', { name: '27.7%' })).toBeInTheDocument();
  });

  it('should render an embedded panel', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { refetchOnWindowFocus: false, retry: false } },
    });
    const pluginResource = {
      kind: 'PluginModule',
      metadata: { name: 'Table', version: '0.1.0' },
      spec: {
        plugins: [
          {
            kind: 'Panel',
            spec: {
              name: 'Table',
              display: {
                name: 'Table',
                description: '',
              },
            },
          },
        ],
      },
    };

    const testPluginLoader: PluginLoader = dynamicImportPluginLoader([
      {
        resource: pluginResource as PluginModuleResource,
        importPlugin: () => import('../Table').then((m) => ({ 'Panel:Table::0.1.0': m.Table })),
      },
    ]);
    render(
      <VirtuosoMockContext.Provider value={VIRTUOSO_MOCK_CONTEXT}>
        <ChartsProvider chartsTheme={testChartsTheme}>
          <QueryClientProvider client={queryClient}>
            <PluginRegistry pluginLoader={testPluginLoader}>
              <TablePanel
                {...TEST_TIME_SERIES_TABLE_PROPS}
                spec={{
                  columnSettings: [
                    {
                      name: 'value',
                      plugin: {
                        // This renders a table panel inside a table panel cell, because we don't have access to other panels from this unit test
                        kind: 'Table',
                        spec: {},
                      },
                    },
                  ],
                }}
                queryResults={[
                  { definition: MOCK_TIME_SERIES_QUERY_DEFINITION, data: MOCK_TIME_SERIES_DATA_MULTIVALUE },
                ]}
              />
            </PluginRegistry>
          </QueryClientProvider>
        </ChartsProvider>
      </VirtuosoMockContext.Provider>,
    );

    // embedded panel is loaded async
    await waitFor(() => {
      // the outer table has two rows
      // each row has one table in the 'value' column
      // in total, 3 tables should be visible
      expect(screen.getAllByRole('table')).toHaveLength(3);
    });
  });

  describe('selection and actions', () => {
    it(
      'should render checkboxes when selection is enabled',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          selection: { enabled: true },
        });

        // Should have checkboxes in the table (header + rows)
        const checkboxes = await screen.findAllByRole('checkbox');
        expect(checkboxes.length).toBeGreaterThan(0);

        // Should have a header checkbox for select all
        const table = screen.getByRole('table');
        const headerRow = within(table).getAllByRole('columnheader');
        expect(headerRow.length).toBeGreaterThan(0);

        // First column header should contain a checkbox
        const firstHeader = headerRow[0];
        if (firstHeader) {
          expect(within(firstHeader).getByRole('checkbox')).toBeInTheDocument();
        }
      },
      TEST_TIMEOUT,
    );

    it(
      'should not render checkboxes when selection is disabled',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          selection: { enabled: false },
        });

        // Should not have any checkboxes
        expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
      },
      TEST_TIMEOUT,
    );

    it(
      'should not render checkboxes by default when selection is not specified',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE);

        // Should not have any checkboxes by default
        expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
      },
      TEST_TIMEOUT,
    );

    it(
      'should allow selecting individual rows when selection is enabled',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          selection: { enabled: true },
        });

        const checkboxes = await screen.findAllByRole('checkbox');
        // First checkbox is header, rest are row checkboxes
        expect(checkboxes.length).toBeGreaterThan(1);

        // Click on the second checkbox (first row)
        const firstRowCheckbox = checkboxes[1];
        if (firstRowCheckbox) {
          userEvent.click(firstRowCheckbox);
          expect(firstRowCheckbox).toBeChecked();
        }
      },
      TEST_TIMEOUT,
    );

    it(
      'should select all rows when clicking header checkbox',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          selection: { enabled: true },
        });

        const checkboxes = await screen.findAllByRole('checkbox');
        // First checkbox is header
        const headerCheckbox = checkboxes[0];
        if (headerCheckbox) {
          userEvent.click(headerCheckbox);
          // After clicking header, all checkboxes should be checked
          const allCheckboxes = screen.getAllByRole('checkbox');
          allCheckboxes.forEach((checkbox) => {
            expect(checkbox).toBeChecked();
          });
        }
      },
      TEST_TIMEOUT,
    );

    it(
      'should render with actions enabled and display them with every row',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          selection: { enabled: true },
          actions: {
            enabled: true,
            displayWithItem: true,
            actionsList: [
              {
                type: 'event',
                name: 'Test Action',
                eventName: 'test-event',
                batchMode: 'individual',
                enabled: true,
              },
            ],
          },
        });

        // Table should render with checkboxes
        const checkboxes = await screen.findAllByRole('checkbox');
        expect(checkboxes.length).toBeGreaterThan(0);

        // Action button should not be visible until a row is selected
        const actionButtons = screen.queryAllByRole('button', { name: 'Test Action' });
        expect(actionButtons).toHaveLength(2); // 2 rows with action buttons
      },
      TEST_TIMEOUT,
    );
  });

  describe('cellSettings with filtered data', () => {
    const MULTI_QUERY_TABLE_OPTIONS: TableOptions = {
      columnSettings: [
        { name: 'timestamp', hide: true },
        { name: 'namespace', header: 'Namespace' },
        { name: 'value #1', header: 'Value 1' },
        { name: 'value #2', header: 'Value 2' },
      ],
      cellSettings: [{ condition: { kind: 'Misc', spec: { value: 'null' } }, text: 'N/A' }],
      transforms: [
        { kind: 'MergeSeries', spec: {} },
        { kind: 'JoinByColumnValue', spec: { columns: ['namespace'] } },
      ],
      enableFiltering: true,
    };

    it(
      'should show N/A for null values and preserve real values in unfiltered multi-query table',
      async () => {
        // Q1 has ns-a and ns-b, Q2 has only ns-a → ns-b's value #2 is null
        renderMultiQueryPanel([MOCK_MULTI_QUERY_DATA_Q1, MOCK_MULTI_QUERY_DATA_Q2], MULTI_QUERY_TABLE_OPTIONS);

        // ns-a should have both values — verify value #2 = 50 is NOT shown as N/A
        expect(await screen.findByRole('cell', { name: 'ns-a' })).toBeInTheDocument();
        expect(await screen.findByRole('cell', { name: '50' })).toBeInTheDocument();

        // ns-b should show N/A for the missing value #2
        expect(await screen.findByRole('cell', { name: 'ns-b' })).toBeInTheDocument();
        const naCells = await screen.findAllByRole('cell', { name: 'N/A' });
        expect(naCells.length).toBeGreaterThanOrEqual(1);

        // Verify real numeric values are preserved (not replaced with N/A)
        expect(await screen.findByRole('cell', { name: '100' })).toBeInTheDocument();
        expect(await screen.findByRole('cell', { name: '200' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'should show N/A for null values after filtering to a row with missing data',
      async () => {
        renderMultiQueryPanel([MOCK_MULTI_QUERY_DATA_Q1, MOCK_MULTI_QUERY_DATA_Q2], MULTI_QUERY_TABLE_OPTIONS);

        // Wait for initial render
        await screen.findByRole('cell', { name: 'ns-b' });

        // Open the filter dropdown on the Namespace column (first filter-enabled column header)
        const filterButtons = screen.getAllByRole('button', { name: 'filter column' });
        await userEvent.click(filterButtons[0]!);

        // Select ns-b in the filter dropdown
        const nsBCheckbox = await screen.findByRole('checkbox', { name: 'ns-b' });
        await userEvent.click(nsBCheckbox);

        // Close the filter popover so the table is no longer aria-hidden
        await userEvent.keyboard('{Escape}');

        // After filtering to ns-b only, N/A should still appear for the missing value #2
        await waitFor(() => {
          const naCells = screen.getAllByRole('cell', { name: 'N/A' });
          expect(naCells.length).toBeGreaterThanOrEqual(1);
        });

        // ns-b's value #1 = 200 should still render correctly (not become N/A)
        expect(screen.getByRole('cell', { name: '200' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'should NOT show N/A for genuine zero values',
      async () => {
        // Q1 has ns-a=100 and ns-b=200, ZERO query has ns-a=50 and ns-b=0
        // ns-b's value #2 is 0 (a real number), not null — must NOT show N/A
        renderMultiQueryPanel([MOCK_MULTI_QUERY_DATA_Q1, MOCK_MULTI_QUERY_DATA_WITH_ZERO], MULTI_QUERY_TABLE_OPTIONS);

        // Both namespaces should be present
        expect(await screen.findByRole('cell', { name: 'ns-a' })).toBeInTheDocument();
        expect(await screen.findByRole('cell', { name: 'ns-b' })).toBeInTheDocument();

        // ns-b's value #2 = 0 should render as 0, not N/A
        expect(await screen.findByRole('cell', { name: '0' })).toBeInTheDocument();

        // No N/A should appear — all cells have real values (100, 200, 50, 0)
        expect(screen.queryAllByRole('cell', { name: 'N/A' })).toHaveLength(0);
      },
      TEST_TIMEOUT,
    );

    it(
      'should show N/A for columns defined in columnSettings but with no data in any query',
      async () => {
        // Simulates Request Hard column: defined in columnSettings as value #3,
        // but the third query returns no data at all (e.g. no ResourceQuotas on cluster)
        const options: TableOptions = {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'namespace', header: 'Namespace' },
            { name: 'value #1', header: 'Value 1' },
            { name: 'value #2', header: 'Value 2' },
            { name: 'value #3', header: 'Value 3 (empty query)' },
          ],
          cellSettings: [{ condition: { kind: 'Misc', spec: { value: 'null' } }, text: 'N/A' }],
          transforms: [
            { kind: 'MergeSeries', spec: {} },
            { kind: 'JoinByColumnValue', spec: { columns: ['namespace'] } },
          ],
          enableFiltering: true,
        };

        // Q1 has data, Q2 has partial data, Q3 is completely empty
        renderMultiQueryPanel(
          [MOCK_MULTI_QUERY_DATA_Q1, MOCK_MULTI_QUERY_DATA_Q2, MOCK_MULTI_QUERY_DATA_EMPTY],
          options,
        );

        // Both namespaces should be present
        expect(await screen.findByRole('cell', { name: 'ns-a' })).toBeInTheDocument();
        expect(await screen.findByRole('cell', { name: 'ns-b' })).toBeInTheDocument();

        // Value 3 column should show N/A for all rows since no query produced data for it
        const naCells = await screen.findAllByRole('cell', { name: 'N/A' });
        // At minimum: ns-b missing value #2 (1) + both rows missing value #3 (2) = 3 N/A cells
        expect(naCells.length).toBeGreaterThanOrEqual(3);
      },
      TEST_TIMEOUT,
    );
  });

  describe('column filtering (shared TableColumnFilterDropdown)', () => {
    const MULTI_QUERY_TABLE_OPTIONS: TableOptions = {
      columnSettings: [
        { name: 'timestamp', hide: true },
        { name: 'namespace', header: 'Namespace' },
        { name: 'value #1', header: 'Value 1' },
        { name: 'value #2', header: 'Value 2' },
      ],
      cellSettings: [{ condition: { kind: 'Misc', spec: { value: 'null' } }, text: 'N/A' }],
      transforms: [
        { kind: 'MergeSeries', spec: {} },
        { kind: 'JoinByColumnValue', spec: { columns: ['namespace'] } },
      ],
      enableFiltering: true,
    };

    it(
      'renders filter buttons in column headers when enableFiltering is true',
      async () => {
        renderMultiQueryPanel([MOCK_MULTI_QUERY_DATA_Q1, MOCK_MULTI_QUERY_DATA_Q2], MULTI_QUERY_TABLE_OPTIONS);

        await screen.findByRole('cell', { name: 'ns-a' });

        // Each visible column header should have a filter button
        const filterButtons = screen.getAllByRole('button', { name: 'filter column' });
        expect(filterButtons.length).toBe(3);
      },
      TEST_TIMEOUT,
    );

    it(
      'does not render filter buttons when enableFiltering is false',
      async () => {
        renderMultiQueryPanel([MOCK_MULTI_QUERY_DATA_Q1, MOCK_MULTI_QUERY_DATA_Q2], {
          ...MULTI_QUERY_TABLE_OPTIONS,
          enableFiltering: false,
        });

        await screen.findByRole('cell', { name: 'ns-a' });

        expect(screen.queryAllByRole('button', { name: 'filter column' })).toHaveLength(0);
      },
      TEST_TIMEOUT,
    );

    it(
      'does not render a filter button for a column with a plugin',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'value', plugin: { kind: 'GaugeChart', spec: {} } },
            { name: 'device' },
          ],
          enableFiltering: true,
        });

        await screen.findByRole('cell', { name: '/dev/vda1' });

        const filterButtons = screen.getAllByRole('button', { name: 'filter column' });
        expect(filterButtons.length).toBeGreaterThan(0);
        expect(
          within(screen.getByRole('columnheader', { name: 'value' })).queryByRole('button', { name: 'filter column' }),
        ).not.toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'does not offer empty string values in the column filter',
      async () => {
        renderMultiQueryPanel([makeData({ '': 1, 'ns-a': 2 })], MULTI_QUERY_TABLE_OPTIONS);

        await screen.findByRole('cell', { name: 'ns-a' });
        await userEvent.click(screen.getAllByRole('button', { name: 'filter column' })[0]!);

        // The dropdown should contain only Select all and the non-empty namespace.
        expect(await screen.findByRole('checkbox', { name: 'ns-a' })).toBeInTheDocument();
        expect(screen.getAllByRole('checkbox')).toHaveLength(2);
      },
      TEST_TIMEOUT,
    );

    it(
      'filtering a column to a single value hides other rows',
      async () => {
        renderMultiQueryPanel([MOCK_MULTI_QUERY_DATA_Q1, MOCK_MULTI_QUERY_DATA_Q2], MULTI_QUERY_TABLE_OPTIONS);

        expect(await screen.findByRole('cell', { name: 'ns-a' })).toBeInTheDocument();
        expect(await screen.findByRole('cell', { name: 'ns-b' })).toBeInTheDocument();

        const filterButtons = screen.getAllByRole('button', { name: 'filter column' });
        await userEvent.click(filterButtons[0]!);

        const nsACheckbox = await screen.findByRole('checkbox', { name: 'ns-a' });
        await userEvent.click(nsACheckbox);

        await userEvent.keyboard('{Escape}');

        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'ns-b' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('cell', { name: 'ns-a' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'cell configs use original data indices so conditional formatting is correct after filtering',
      async () => {
        const options: TableOptions = {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'namespace', header: 'Namespace' },
            { name: 'value #1', header: 'Value 1' },
            { name: 'value #2', header: 'Value 2' },
          ],
          cellSettings: [
            { condition: { kind: 'Value', spec: { value: '100' } }, textColor: '#00ff00' },
            { condition: { kind: 'Value', spec: { value: '200' } }, textColor: '#ffff00' },
          ],
          transforms: [
            { kind: 'MergeSeries', spec: {} },
            { kind: 'JoinByColumnValue', spec: { columns: ['namespace'] } },
          ],
          enableFiltering: true,
        };

        const queryResults = [
          { definition: MOCK_TIME_SERIES_QUERY_DEFINITION, data: MOCK_MULTI_QUERY_DATA_Q1 },
          { definition: MOCK_TIME_SERIES_QUERY_DEFINITION, data: MOCK_MULTI_QUERY_DATA_Q2 },
        ];
        render(
          <SelectionProvider>
            <ItemActionsProvider>
              <VirtuosoMockContext.Provider value={VIRTUOSO_MOCK_CONTEXT}>
                <ChartsProvider chartsTheme={testChartsTheme}>
                  <TablePanel {...TEST_TIME_SERIES_TABLE_PROPS} spec={options} queryResults={queryResults} />
                </ChartsProvider>
              </VirtuosoMockContext.Provider>
            </ItemActionsProvider>
          </SelectionProvider>,
        );

        // Before filtering: both rows present, ns-b value #1=200 should be yellow
        await screen.findByRole('cell', { name: 'ns-b' });
        const nsBValueCell = await findCellContent('1_value #1');
        expect(nsBValueCell).toHaveStyle({ color: '#ffff00' });

        // Filter to show only ns-b
        const filterButtons = screen.getAllByRole('button', { name: 'filter column' });
        await userEvent.click(filterButtons[0]!);
        const nsBCheckbox = await screen.findByRole('checkbox', { name: 'ns-b' });
        await userEvent.click(nsBCheckbox);

        // Close the popover so the table is no longer aria-hidden
        await userEvent.keyboard('{Escape}');

        // ns-a hidden; ns-b's conditional color must still be yellow (original index preserved)
        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'ns-a' })).not.toBeInTheDocument();
        });
        const nsBValueCellAfterFilter = await findCellContent('1_value #1');
        expect(nsBValueCellAfterFilter).toHaveStyle({ color: '#ffff00' });
      },
      TEST_TIMEOUT,
    );

    it(
      'filtering Value 2 column to default null text keeps ns-b and hides ns-a when no display text is set',
      async () => {
        const optionsWithDefaultNullText: TableOptions = {
          ...MULTI_QUERY_TABLE_OPTIONS,
          cellSettings: [{ condition: { kind: 'Misc', spec: { value: 'null' } } }],
        };
        renderMultiQueryPanel([MOCK_MULTI_QUERY_DATA_Q1, MOCK_MULTI_QUERY_DATA_Q2], optionsWithDefaultNullText);

        expect(await screen.findByRole('cell', { name: 'ns-a' })).toBeInTheDocument();
        expect(await screen.findByRole('cell', { name: 'ns-b' })).toBeInTheDocument();

        // ns-b value #2 is null → rendered as "null" (the default misc display text)
        const nullCells = await screen.findAllByRole('cell', { name: 'null' });
        expect(nullCells.length).toBeGreaterThanOrEqual(1);

        // Filter Value 2 column (index 2) to "null"
        const filterButtons = screen.getAllByRole('button', { name: 'filter column' });
        await userEvent.click(filterButtons[2]!);

        const nullCheckbox = await screen.findByRole('checkbox', { name: 'null' });
        await userEvent.click(nullCheckbox);

        await userEvent.keyboard('{Escape}');

        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'ns-a' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('cell', { name: 'ns-b' })).toBeInTheDocument();
        expect(screen.getByRole('cell', { name: '200' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'filtering Value 2 column to N/A keeps ns-b and hides ns-a',
      async () => {
        renderMultiQueryPanel([MOCK_MULTI_QUERY_DATA_Q1, MOCK_MULTI_QUERY_DATA_Q2], MULTI_QUERY_TABLE_OPTIONS);

        expect(await screen.findByRole('cell', { name: 'ns-a' })).toBeInTheDocument();
        expect(await screen.findByRole('cell', { name: 'ns-b' })).toBeInTheDocument();

        const filterButtons = screen.getAllByRole('button', { name: 'filter column' });
        await userEvent.click(filterButtons[2]!);

        const naCheckbox = await screen.findByRole('checkbox', { name: 'N/A' });
        await userEvent.click(naCheckbox);

        await userEvent.keyboard('{Escape}');

        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'ns-a' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('cell', { name: 'ns-b' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'sorts formatted numeric filter options by magnitude rather than lexicographically',
      async () => {
        const MIB = 1024 * 1024;
        const GIB = 1024 * MIB;
        const bytesData = makeData({ 'ns-a': 1.5 * GIB, 'ns-b': 143 * MIB, 'ns-c': 25 * GIB });
        renderPanel(bytesData, {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'namespace', header: 'Namespace' },
            { name: 'value', header: 'Memory', format: { unit: 'bytes', decimalPlaces: 1 } },
          ],
          enableFiltering: true,
        });

        await screen.findByRole('cell', { name: 'ns-a' });

        const memoryHeader = screen.getByRole('columnheader', { name: 'Memory' });
        await userEvent.click(within(memoryHeader).getByRole('button', { name: 'filter column' }));

        const checkboxes = await screen.findAllByRole('checkbox');
        const optionLabels = checkboxes.slice(1).map((cb) => cb.closest('label')?.textContent?.trim());
        expect(optionLabels).toEqual(['143 MiB', '1.5 GiB', '25 GiB']);
      },
      TEST_TIMEOUT,
    );
    it(
      'filter dropdown shows mapped text (false/true) not raw values (0/1) — issue #4551',
      async () => {
        const options: TableOptions = {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'namespace', header: 'Namespace' },
            { name: 'value', header: 'Status' },
          ],
          cellSettings: [
            { condition: { kind: 'Value', spec: { value: '0' } }, text: 'false' },
            { condition: { kind: 'Value', spec: { value: '1' } }, text: 'true' },
          ],
          enableFiltering: true,
        };

        renderPanel(makeData({ 'row-a': 0, 'row-b': 1 }), options);

        await screen.findByRole('cell', { name: 'row-a' });

        // Open the filter dropdown for the Status column
        const statusHeader = screen.getByRole('columnheader', { name: 'Status' });
        await userEvent.click(within(statusHeader).getByRole('button', { name: 'filter column' }));

        // The dropdown must offer "false" and "true", not "0" and "1"
        expect(await screen.findByRole('checkbox', { name: 'false' })).toBeInTheDocument();
        expect(await screen.findByRole('checkbox', { name: 'true' })).toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: '0' })).not.toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: '1' })).not.toBeInTheDocument();

        // Filter to "true" — only row-b (value=1) should remain
        await userEvent.click(screen.getByRole('checkbox', { name: 'true' }));
        await userEvent.keyboard('{Escape}');

        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'row-a' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('cell', { name: 'row-b' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'filter dropdown shows formatted labels and filters by formatted value for a bytes column',
      async () => {
        // ns-b ≈ 143 MiB, ns-c ≈ 25.6 GiB — raw integers must NOT appear in the dropdown
        const bytesData = makeData({ 'ns-b': 150_000_000, 'ns-c': 27_487_790_694 });
        renderPanel(bytesData, {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'namespace', header: 'Namespace' },
            { name: 'value', header: 'Memory', format: { unit: 'bytes' } },
          ],
          enableFiltering: true,
        });

        await screen.findByRole('cell', { name: 'ns-b' });

        // Open the filter dropdown for the Memory column
        const memoryHeader = screen.getByRole('columnheader', { name: 'Memory' });
        await userEvent.click(within(memoryHeader).getByRole('button', { name: 'filter column' }));

        // Dropdown must show formatted labels, not raw integers
        const mibOption = await screen.findByRole('checkbox', { name: /MiB/ });
        const gibOption = await screen.findByRole('checkbox', { name: /GiB/ });
        expect(mibOption).toBeInTheDocument();
        expect(gibOption).toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: '150000000' })).not.toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: '27487790694' })).not.toBeInTheDocument();

        // Filter to the MiB row; ns-c (GiB) must be hidden
        await userEvent.click(mibOption);
        await userEvent.keyboard('{Escape}');

        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'ns-c' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('cell', { name: 'ns-b' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'sorts formatted numeric filter options by magnitude rather than lexicographically',
      async () => {
        const MIB = 1024 * 1024;
        const GIB = 1024 * MIB;
        const bytesData = makeData({ 'ns-a': 1.5 * GIB, 'ns-b': 143 * MIB, 'ns-c': 25 * GIB });
        renderPanel(bytesData, {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'namespace', header: 'Namespace' },
            { name: 'value', header: 'Memory', format: { unit: 'bytes', decimalPlaces: 1 } },
          ],
          enableFiltering: true,
        });

        await screen.findByRole('cell', { name: 'ns-a' });

        const memoryHeader = screen.getByRole('columnheader', { name: 'Memory' });
        await userEvent.click(within(memoryHeader).getByRole('button', { name: 'filter column' }));

        const checkboxes = await screen.findAllByRole('checkbox');
        const optionLabels = checkboxes.slice(1).map((cb) => cb.closest('label')?.textContent?.trim());
        expect(optionLabels).toEqual(['143 MiB', '1.5 GiB', '25 GiB']);
      },
      TEST_TIMEOUT,
    );

    it(
      'tags column does not offer empty string labels in the filter dropdown',
      async () => {
        const tagsData: TimeSeriesData = {
          timeRange: { start: new Date(1666625535000), end: new Date(1666625535000) },
          stepMs: 24379,
          series: [
            {
              name: 'service="svc-a"',
              values: [[1666479357903, 1]],
              labels: { service: 'svc-a', env: 'prod' },
            },
            {
              name: 'service="svc-b"',
              values: [[1666479357903, 2]],
              // Empty env value: a matching cell setting gives it a background color but no text
              labels: { service: 'svc-b', env: '' },
            },
          ],
        };
        renderPanel(tagsData, {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'service', header: 'Service' },
            {
              name: 'env',
              header: 'Env',
              tags: { delimiter: ',' },
              cellSettings: [{ condition: { kind: 'Misc', spec: { value: 'empty' } }, backgroundColor: '#ff0000' }],
            },
            { name: 'value', hide: true },
          ],
          enableFiltering: true,
        });

        await screen.findByRole('cell', { name: 'svc-a' });

        const envHeader = screen.getByRole('columnheader', { name: 'Env' });
        await userEvent.click(within(envHeader).getByRole('button', { name: 'filter column' }));

        // Only "Select all" + "prod" — no labelless checkbox for the empty value
        expect(await screen.findByRole('checkbox', { name: 'prod' })).toBeInTheDocument();
        expect(screen.getAllByRole('checkbox')).toHaveLength(2);
      },
      TEST_TIMEOUT,
    );

    it(
      'tags column with delimiter splits values into individual filter options',
      async () => {
        const tagsData: TimeSeriesData = {
          timeRange: { start: new Date(1666625535000), end: new Date(1666625535000) },
          stepMs: 24379,
          series: [
            {
              name: 'service="svc-a"',
              values: [[1666479357903, 1]],
              labels: { service: 'svc-a', tags: 'prod,eu' },
            },
            {
              name: 'service="svc-b"',
              values: [[1666479357903, 2]],
              labels: { service: 'svc-b', tags: 'staging,us' },
            },
          ],
        };
        renderPanel(tagsData, {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'service', header: 'Service' },
            { name: 'tags', header: 'Tags', tags: { delimiter: ',' } },
            { name: 'value', hide: true },
          ],
          enableFiltering: true,
        });

        await screen.findByRole('cell', { name: 'svc-a' });

        const tagsHeader = screen.getByRole('columnheader', { name: 'Tags' });
        await userEvent.click(within(tagsHeader).getByRole('button', { name: 'filter column' }));

        // Each individual tag must appear as its own checkbox
        expect(await screen.findByRole('checkbox', { name: 'prod' })).toBeInTheDocument();
        expect(await screen.findByRole('checkbox', { name: 'eu' })).toBeInTheDocument();
        expect(await screen.findByRole('checkbox', { name: 'staging' })).toBeInTheDocument();
        expect(await screen.findByRole('checkbox', { name: 'us' })).toBeInTheDocument();
        // The raw joined strings must NOT appear
        expect(screen.queryByRole('checkbox', { name: 'prod,eu' })).not.toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: 'staging,us' })).not.toBeInTheDocument();

        // Filtering on "prod" keeps svc-a (has "prod") and hides svc-b (has no "prod")
        await userEvent.click(screen.getByRole('checkbox', { name: 'prod' }));
        await userEvent.keyboard('{Escape}');
        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'svc-b' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('cell', { name: 'svc-a' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'tags filter: selecting a tag shared by two rows keeps both; selecting two tags keeps any matching row',
      async () => {
        const tagsData: TimeSeriesData = {
          timeRange: { start: new Date(1666625535000), end: new Date(1666625535000) },
          stepMs: 24379,
          series: [
            {
              name: 'service="svc-a"',
              values: [[1666479357903, 1]],
              labels: { service: 'svc-a', tags: 'prod,eu' },
            },
            {
              name: 'service="svc-b"',
              values: [[1666479357903, 2]],
              labels: { service: 'svc-b', tags: 'prod,us' },
            },
            {
              name: 'service="svc-c"',
              values: [[1666479357903, 3]],
              labels: { service: 'svc-c', tags: 'staging,eu' },
            },
          ],
        };
        renderPanel(tagsData, {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'service', header: 'Service' },
            { name: 'tags', header: 'Tags', tags: { delimiter: ',' } },
            { name: 'value', hide: true },
          ],
          enableFiltering: true,
        });

        await screen.findByRole('cell', { name: 'svc-a' });

        const tagsHeader = screen.getByRole('columnheader', { name: 'Tags' });
        await userEvent.click(within(tagsHeader).getByRole('button', { name: 'filter column' }));

        // Selecting "prod" keeps svc-a and svc-b (both have prod), hides svc-c
        const prodCheckbox = await screen.findByRole('checkbox', { name: 'prod' });
        await userEvent.click(prodCheckbox);
        await userEvent.keyboard('{Escape}');
        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'svc-c' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('cell', { name: 'svc-a' })).toBeInTheDocument();
        expect(screen.getByRole('cell', { name: 'svc-b' })).toBeInTheDocument();

        // Also selecting "staging" brings svc-c back (any selected tag matches)
        await userEvent.click(within(tagsHeader).getByRole('button', { name: 'filter column' }));
        const stagingCheckbox = await screen.findByRole('checkbox', { name: 'staging' });
        await userEvent.click(stagingCheckbox);
        await userEvent.keyboard('{Escape}');
        await waitFor(() => {
          expect(screen.getByRole('cell', { name: 'svc-c' })).toBeInTheDocument();
        });
        expect(screen.getByRole('cell', { name: 'svc-a' })).toBeInTheDocument();
        expect(screen.getByRole('cell', { name: 'svc-b' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'tags filter: cell setting rename shows renamed label in dropdown and filters correctly',
      async () => {
        const tagsData: TimeSeriesData = {
          timeRange: { start: new Date(1666625535000), end: new Date(1666625535000) },
          stepMs: 24379,
          series: [
            {
              name: 'service="svc-a"',
              values: [[1666479357903, 1]],
              labels: { service: 'svc-a', env: 'prod' },
            },
            {
              name: 'service="svc-b"',
              values: [[1666479357903, 2]],
              labels: { service: 'svc-b', env: 'staging' },
            },
          ],
        };
        renderPanel(tagsData, {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'service', header: 'Service' },
            {
              name: 'env',
              header: 'Env',
              tags: {},
              cellSettings: [
                {
                  condition: { kind: 'Value', spec: { value: 'prod' } },
                  text: 'Production',
                  backgroundColor: '#388e3c',
                },
              ],
            },
            { name: 'value', hide: true },
          ],
          enableFiltering: true,
        });

        await screen.findByRole('cell', { name: 'svc-a' });

        const envHeader = screen.getByRole('columnheader', { name: 'Env' });
        await userEvent.click(within(envHeader).getByRole('button', { name: 'filter column' }));

        // Dropdown shows the renamed label, not the raw value
        const productionCheckbox = await screen.findByRole('checkbox', { name: 'Production' });
        expect(productionCheckbox).toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: 'prod' })).not.toBeInTheDocument();

        // Filtering on "Production" keeps svc-a, hides svc-b
        await userEvent.click(productionCheckbox);
        await userEvent.keyboard('{Escape}');
        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'svc-b' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('cell', { name: 'svc-a' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'tags column without delimiter treats each full value as a single filter option',
      async () => {
        const tagsData: TimeSeriesData = {
          timeRange: { start: new Date(1666625535000), end: new Date(1666625535000) },
          stepMs: 24379,
          series: [
            {
              name: 'service="svc-a"',
              values: [[1666479357903, 1]],
              // Contains a comma: would be split into two tags if a delimiter were applied
              labels: { service: 'svc-a', env: 'prod,eu' },
            },
            {
              name: 'service="svc-b"',
              values: [[1666479357903, 2]],
              labels: { service: 'svc-b', env: 'staging,us' },
            },
          ],
        };
        renderPanel(tagsData, {
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'service', header: 'Service' },
            { name: 'env', header: 'Env', tags: {} },
            { name: 'value', hide: true },
          ],
          enableFiltering: true,
        });

        await screen.findByRole('cell', { name: 'svc-a' });

        const envHeader = screen.getByRole('columnheader', { name: 'Env' });
        await userEvent.click(within(envHeader).getByRole('button', { name: 'filter column' }));

        // Each full value is a single option; the comma must NOT trigger a split
        expect(await screen.findByRole('checkbox', { name: 'prod,eu' })).toBeInTheDocument();
        expect(await screen.findByRole('checkbox', { name: 'staging,us' })).toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: 'prod' })).not.toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: 'eu' })).not.toBeInTheDocument();

        // Filtering on "prod,eu" keeps svc-a, hides svc-b
        await userEvent.click(screen.getByRole('checkbox', { name: 'prod,eu' }));
        await userEvent.keyboard('{Escape}');
        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'svc-b' })).not.toBeInTheDocument();
        });
        expect(screen.getByRole('cell', { name: 'svc-a' })).toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'active filter survives an empty-data refresh',
      async () => {
        const { rerender } = renderTablePanel(MULTI_QUERY_TABLE_OPTIONS, [
          MOCK_MULTI_QUERY_DATA_Q1,
          MOCK_MULTI_QUERY_DATA_Q2,
        ]);

        // Apply a filter: keep only ns-a
        expect(await screen.findByRole('cell', { name: 'ns-a' })).toBeInTheDocument();
        const filterButtons = screen.getAllByRole('button', { name: 'filter column' });
        await userEvent.click(filterButtons[0]!);
        const nsACheckbox = await screen.findByRole('checkbox', { name: 'ns-a' });
        await userEvent.click(nsACheckbox);
        await userEvent.keyboard('{Escape}');
        await waitFor(() => {
          expect(screen.queryByRole('cell', { name: 'ns-b' })).not.toBeInTheDocument();
        });

        // Simulate empty-data refresh: Table hidden via display:none, not unmounted
        rerender([]);

        // Data returns: filter should still be active
        rerender([MOCK_MULTI_QUERY_DATA_Q1, MOCK_MULTI_QUERY_DATA_Q2]);

        await screen.findByRole('cell', { name: 'ns-a' });
        expect(screen.queryByRole('cell', { name: 'ns-b' })).not.toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );
  });

  describe('column format with conditional cell settings', () => {
    // value #1 holds byte values: 0, ~143 MiB and ~25.6 GiB
    const QUERY_1 = makeData({ 'ns-a': 0, 'ns-b': 150000000, 'ns-c': 27487790694 });
    const QUERY_2 = makeData({ 'ns-a': 1, 'ns-b': 2, 'ns-c': 3 });

    const BYTES_CELL_CONDITIONS: NonNullable<TableOptions['cellSettings']> = [
      { condition: { kind: 'Value', spec: { value: '0' } }, textColor: '#12470c' },
      { condition: { kind: 'Range', spec: { min: 1, max: 300000000 } }, textColor: '#FFCC00' },
      { condition: { kind: 'Range', spec: { min: 300000000, max: 100000000000000 } }, textColor: '#C4162a' },
    ];

    const renderBytesPanel = (options: TableOptions): void => {
      const queryResults = [QUERY_1, QUERY_2].map((data) => ({
        definition: MOCK_TIME_SERIES_QUERY_DEFINITION,
        data,
      }));
      render(
        <SelectionProvider>
          <ItemActionsProvider>
            <VirtuosoMockContext.Provider value={VIRTUOSO_MOCK_CONTEXT}>
              <ChartsProvider chartsTheme={testChartsTheme}>
                <TablePanel
                  {...TEST_TIME_SERIES_TABLE_PROPS}
                  spec={{
                    transforms: [
                      { kind: 'MergeSeries', spec: {} },
                      { kind: 'JoinByColumnValue', spec: { columns: ['namespace'] } },
                    ],
                    ...options,
                  }}
                  queryResults={queryResults}
                />
              </ChartsProvider>
            </VirtuosoMockContext.Provider>
          </ItemActionsProvider>
        </SelectionProvider>,
      );
    };

    it(
      'applies the column unit when no cell settings are configured',
      async () => {
        renderBytesPanel({
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'namespace' },
            { name: 'value #1', header: 'Mem', format: { unit: 'bytes' } },
          ],
        });
        await expectFormattedBytes();
        expect(await findCellContent('2_value #1')).not.toHaveStyle({ color: '#C4162a' });
      },
      TEST_TIMEOUT,
    );

    it(
      'keeps the column unit when column-level conditional formatting matches',
      async () => {
        renderBytesPanel({
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'namespace' },
            { name: 'value #1', header: 'Mem', format: { unit: 'bytes' }, cellSettings: BYTES_CELL_CONDITIONS },
          ],
        });
        await expectFormattedBytes();
        await expectConditionalColors();
      },
      TEST_TIMEOUT,
    );

    it(
      'keeps the column unit when global conditional formatting matches',
      async () => {
        renderBytesPanel({
          columnSettings: [
            { name: 'timestamp', hide: true },
            { name: 'namespace' },
            { name: 'value #1', header: 'Mem', format: { unit: 'bytes' } },
          ],
          cellSettings: BYTES_CELL_CONDITIONS,
        });
        await expectFormattedBytes();
        await expectConditionalColors();
      },
      TEST_TIMEOUT,
    );
  });

  describe('tags', () => {
    it(
      'renders a single tag per cell without delimiter',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, { columnSettings: [{ name: 'env', tags: {} }] });
        const cell = await screen.findByTestId('0_env');
        const tags = within(cell).getAllByTestId('table-tag');
        expect(tags).toHaveLength(1);
        expect(tags[0]).toHaveTextContent('demo');
      },
      TEST_TIMEOUT,
    );

    it(
      'splits on delimiter and drops empty parts',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          columnSettings: [{ name: 'device', tags: { delimiter: '/' } }],
        });
        const tags = within(await screen.findByTestId('0_device')).getAllByTestId('table-tag');
        expect(tags.map((t) => t.textContent)).toEqual(['dev', 'vda1']);
      },
      TEST_TIMEOUT,
    );

    it(
      'global cell settings color the tag, not the cell',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          cellSettings: [
            { condition: { kind: 'Value', spec: { value: 'demo' } }, text: 'DEMO', backgroundColor: '#ff0000' },
          ],
          columnSettings: [{ name: 'env', tags: {} }],
        });
        const cell = await screen.findByTestId('0_env');
        const tag = within(cell).getByTestId('table-tag');
        expect(tag).toHaveTextContent('DEMO');
        expect(tag).toHaveStyle({ backgroundColor: '#ff0000' });
        // The cell background is applied on the inner element, not on the <td>
        expect(cell.querySelector('[id="original-cell"]')).not.toHaveStyle({ backgroundColor: '#ff0000' });
      },
      TEST_TIMEOUT,
    );

    it(
      'keeps conditional formatting on non-tag columns',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          cellSettings: [{ condition: { kind: 'Value', spec: { value: 'demo' } }, text: 'DEMO' }],
          columnSettings: [{ name: 'device', tags: {} }],
        });
        const cell = await screen.findByTestId('0_env');
        expect(cell).toHaveTextContent('DEMO');
        expect(within(cell).queryByTestId('table-tag')).not.toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'global background-only rule paints the tag, not the cell',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          cellSettings: [{ condition: { kind: 'Value', spec: { value: 'demo' } }, backgroundColor: '#ff0000' }],
          columnSettings: [{ name: 'env', tags: {} }],
        });
        const cell = await screen.findByTestId('0_env');
        expect(within(cell).getByTestId('table-tag')).toHaveStyle({ backgroundColor: '#ff0000' });
        expect(cell.querySelector('[id="original-cell"]')).not.toHaveStyle({ backgroundColor: '#ff0000' });
      },
      TEST_TIMEOUT,
    );

    it(
      'applies the column alignment to tags',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, { columnSettings: [{ name: 'env', tags: {}, align: 'right' }] });
        const cell = await screen.findByTestId('0_env');
        expect(within(cell).getByTestId('table-tags')).toHaveStyle({ justifyContent: 'flex-end' });
      },
      TEST_TIMEOUT,
    );

    it(
      'colors tags from the theme palette in palette color mode',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          columnSettings: [{ name: 'env', tags: { colorMode: 'palette' } }],
        });
        const palette = testChartsTheme.echartsTheme.color as string[];
        expect(palette.length).toBeGreaterThan(0);
        const tag = within(await screen.findByTestId('0_env')).getByTestId('table-tag');
        expect(tag).toHaveStyle({ backgroundColor: getPaletteColor('demo', palette) });
      },
      TEST_TIMEOUT,
    );

    it(
      'plugin wins over tags',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          columnSettings: [{ name: 'value', tags: {}, plugin: { kind: 'GaugeChart', spec: {} } }],
        });
        const cell = await screen.findByTestId('0_value');
        expect(within(cell).queryByTestId('table-tag')).not.toBeInTheDocument();
      },
      TEST_TIMEOUT,
    );

    it(
      'uses the column cell description on hover when set',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          columnSettings: [{ name: 'device', tags: { delimiter: '/' }, cellDescription: 'Device path' }],
        });
        expect(await screen.findByTestId('0_device')).toHaveAttribute('title', 'Device path');
      },
      TEST_TIMEOUT,
    );

    it(
      'shows the raw value on hover',
      async () => {
        renderPanel(MOCK_TIME_SERIES_DATA_SINGLEVALUE, {
          columnSettings: [{ name: 'device', tags: { delimiter: '/' } }],
        });
        expect(await screen.findByTestId('0_device')).toHaveAttribute('title', '/dev/vda1');
      },
      TEST_TIMEOUT,
    );
  });
});
