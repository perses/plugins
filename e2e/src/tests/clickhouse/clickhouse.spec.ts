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

import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

const DASHBOARD = '/projects/e2eproject/dashboards/clickhouse';
const EXPLORER = '/explore?explorer=ClickHouse-ClickHouseExplorer';
// The datasource of the dashboard is proxied by Perses: its requests are answered here, in place of ClickHouse.
const PROXY = /\/proxy\/globaldatasources\/e2e-clickhouse/;
const FORMAT = 'JSONCompactEachRowWithNamesAndTypes';

type Rows = unknown[][];

function minutesAgo(minutes: number): string {
  const time = new Date(Date.now() - minutes * 60_000);
  time.setUTCSeconds(0, 0);
  return time.toISOString().replace('.000Z', 'Z');
}

const LOG_COLUMNS: Rows = [
  ['Timestamp', 'DateTime64(9)'],
  ['Body', 'String'],
  ['SeverityText', 'LowCardinality(String)'],
  ['SeverityNumber', 'UInt8'],
  ['ServiceName', 'LowCardinality(String)'],
  ['LogAttributes', 'Map(LowCardinality(String), String)'],
];

// What ClickHouse would answer to the statements reading its schema: the tables, their columns and their values.
function answerSchema(sql: string): Rows | undefined {
  if (sql.includes('FROM system.tables')) {
    return [
      ['database', 'name', 'engine', 'total_rows', 'total_bytes', 'comment', 'sorting_key', 'is_default'],
      ['String', 'String', 'String', 'Nullable(UInt64)', 'Nullable(UInt64)', 'String', 'String', 'UInt8'],
      ['otel', 'otel_logs', 'MergeTree', '1200', '4096', '', 'ServiceName, Timestamp', 1],
      ['otel', 'otel_traces', 'MergeTree', '5600', '8192', '', 'ServiceName, SpanName', 1],
      ['warehouse', 'orders', 'MergeTree', '42', '512', '', 'id', 0],
    ];
  }
  if (sql.includes('FROM system.columns')) {
    return [
      ['name', 'type', 'comment', 'is_in_sorting_key', 'is_in_partition_key'],
      ['String', 'String', 'String', 'UInt8', 'UInt8'],
      ...(sql.includes("table = 'otel_logs'") ? LOG_COLUMNS.map(([name, type]) => [name, type, '', 0, 0]) : []),
    ];
  }
  if (sql.includes('AS map_key')) {
    return [
      ['map_column', 'map_key', 'rows', 'is_numeric'],
      ['String', 'String', 'UInt64', 'Nullable(UInt8)'],
      ['LogAttributes', 'order.id', '40', 1],
    ];
  }
  if (sql.includes('AS sampled')) {
    return [
      ['value', 'rows'],
      ['String', 'UInt64'],
      ['checkout', '120'],
      ['frontend', '80'],
    ];
  }
  if (sql.includes('count() AS logs')) {
    return [
      ['time', 'level', 'logs'],
      ['DateTime', 'String', 'UInt64'],
      [minutesAgo(2), 'info', '1'],
      [minutesAgo(1), 'error', '1'],
    ];
  }
  return undefined;
}

// What ClickHouse would answer to the statements of the dashboard and of the explorer.
function answer(sql: string): Rows {
  const schema = answerSchema(sql);
  if (schema) return schema;
  if (sql.includes('AS p95_ms')) {
    // The rows come in the order of the query, which is not the one of any column.
    return [
      ['spans', 'ServiceName', 'p95_ms'],
      ['UInt64', 'LowCardinality(String)', 'Float64'],
      ['12', 'frontend', 3.5],
      ['40', 'checkout', 1.25],
      ['7', 'payment', 2],
    ];
  }
  if (sql.includes('DISTINCT ServiceName')) {
    return [['ServiceName'], ['LowCardinality(String)'], ['checkout'], ['frontend']];
  }
  if (sql.includes('FROM otel_logs')) {
    return [
      ['Timestamp', 'Body', 'SeverityText', 'ServiceName'],
      ['DateTime64(9)', 'String', 'LowCardinality(String)', 'LowCardinality(String)'],
      [minutesAgo(1), 'payment failed: card declined', 'ERROR', 'checkout'],
      [minutesAgo(2), 'order placed', 'INFO', 'checkout'],
    ];
  }
  return [
    ['time', 'ServiceName', 'requests'],
    ['DateTime', 'LowCardinality(String)', 'UInt64'],
    [minutesAgo(3), 'checkout', '12'],
    [minutesAgo(2), 'checkout', '15'],
    [minutesAgo(1), 'checkout', '9'],
  ];
}

// Answers the queries of the page as ClickHouse does, and returns the statements it receives.
async function mockClickHouse(page: Page): Promise<string[]> {
  const statements: string[] = [];
  await page.route(PROXY, async (route) => {
    const sql = route.request().postData() ?? '';
    statements.push(sql);
    await route.fulfill({
      status: 200,
      contentType: 'text/plain; charset=UTF-8',
      headers: { 'X-ClickHouse-Format': FORMAT, 'X-ClickHouse-Timezone': 'UTC' },
      body: `${answer(sql)
        .map((row) => JSON.stringify(row))
        .join('\n')}\n`,
    });
  });
  return statements;
}

test.describe('ClickHouse plugin', () => {
  test('displays the results of its queries on a dashboard', async ({ page }) => {
    const statements = await mockClickHouse(page);

    await page.goto(DASHBOARD);

    // The series is named with the format of the query, and the logs are listed with their lines.
    await expect(page.getByText('requests of checkout')).toBeVisible();
    await expect(page.getByText('payment failed: card declined')).toBeVisible();

    // The chart query was sent with its macros and the variable of the dashboard replaced.
    const chartQuery = statements.find((sql) => sql.includes('AS requests')) ?? '';
    expect(chartQuery).toMatch(/toStartOfInterval\(toDateTime\(Timestamp\), INTERVAL \d+ second\) AS time/);
    expect(chartQuery).toMatch(/\(Timestamp >= toDateTime\(\d+\) AND Timestamp <= toDateTime\(\d+\)\)/);
    expect(chartQuery).toContain("ServiceName IN ('checkout')");
    expect(statements.join('\n')).not.toContain('$__');
  });

  test('lists the values of a variable from its query', async ({ page }) => {
    const statements = await mockClickHouse(page);

    await page.goto(DASHBOARD);
    await expect(page.getByText('requests of checkout')).toBeVisible();

    await page.getByRole('combobox', { name: 'service' }).click();
    await page.getByRole('option', { name: 'frontend' }).click();

    // Selecting a second value runs the chart query again with both of them.
    await expect
      .poll(() => statements.some((sql) => sql.includes("ServiceName IN ('checkout','frontend')")))
      .toBe(true);
  });

  test('displays the error of ClickHouse when a query fails', async ({ page }) => {
    await page.route(PROXY, async (route) => {
      await route.fulfill({
        status: 404,
        contentType: 'text/plain; charset=UTF-8',
        body: "Code: 60. DB::Exception: Unknown table expression identifier 'otel_traces'. (UNKNOWN_TABLE) (version 26.9.1.1 (official build))\n",
      });
    });

    await page.goto(DASHBOARD);

    await expect(
      page.getByText('ClickHouse query failed: Code: 60. DB::Exception: Unknown table expression identifier').first(),
    ).toBeVisible();
  });

  test('shows the result of a query in the table tab as ClickHouse returns it', async ({ page }) => {
    await mockClickHouse(page);
    const query = {
      kind: 'TimeSeriesQuery',
      spec: {
        plugin: {
          kind: 'ClickHouseTimeSeriesQuery',
          spec: {
            query:
              'SELECT count() AS spans, ServiceName, quantile(0.95)(Duration) / 1e6 AS p95_ms FROM otel_traces WHERE $__timeFilter(Timestamp) GROUP BY ServiceName ORDER BY p95_ms DESC',
          },
        },
      },
    };

    await page.goto(`${EXPLORER}&data=${encodeURIComponent(JSON.stringify({ tab: 'table', queries: [query] }))}`);

    // The columns keep the names and the order of the SELECT, and the rows the order of the query.
    await expect(page.getByRole('columnheader')).toHaveText(['spans', 'ServiceName', 'p95_ms']);
    await expect(page.getByRole('row').nth(1)).toContainText('frontend');
    await expect(page.getByRole('row').nth(2)).toContainText('checkout');
    await expect(page.getByRole('row').nth(3)).toContainText('payment');
  });

  test('filters the logs on a value of their fields', async ({ page }) => {
    const statements = await mockClickHouse(page);
    const query = {
      kind: 'LogQuery',
      spec: {
        plugin: {
          kind: 'ClickHouseLogQuery',
          spec: {
            query:
              'SELECT Timestamp, Body, SeverityText, ServiceName\nFROM otel_logs\nWHERE $__timeFilter(Timestamp)\nORDER BY Timestamp DESC\nLIMIT 1000',
          },
        },
      },
    };
    await page.goto(`${EXPLORER}&data=${encodeURIComponent(JSON.stringify({ tab: 'logs', logQueries: [query] }))}`);

    // The fields of the logs are listed beside them, with their values.
    await expect(page.getByText('Among the 2 logs of the query.')).toBeVisible();
    await page.getByRole('button', { name: 'Filter out SeverityText = INFO' }).click();

    // The filter is written by the builder, and the logs are read again.
    await expect
      .poll(() => statements.some((sql) => /^SELECT Timestamp, Body.*AND SeverityText != 'INFO'/s.test(sql)))
      .toBe(true);
  });

  test('browses the schema of a datasource and queries a table with the query builder', async ({ page }) => {
    const statements = await mockClickHouse(page);

    await page.goto(`${EXPLORER}&data=${encodeURIComponent(JSON.stringify({ tab: 'schema' }))}`);

    // The tables of the database of the datasource are listed: the ones of the other databases are a click away.
    await expect(page.getByRole('button', { name: /^otel_traces/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^orders/ })).toBeHidden();
    await page.getByRole('button', { name: /^otel_logs/ }).click();
    await expect(page.getByText('OpenTelemetry logs')).toBeVisible();

    // A column unfolds to show its values.
    await page.getByRole('button', { name: 'Show the values of ServiceName' }).click();
    await expect(page.getByRole('table', { name: 'Columns of the table' }).getByText('frontend')).toBeVisible();

    // The table is queried from the logs tab, with the query the builder writes for it.
    await page.getByRole('button', { name: 'Browse rows' }).click();
    await expect(page.getByRole('tab', { name: 'Logs' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('Table', { exact: true })).toHaveValue('otel_logs');
    await expect(page.getByText('payment failed: card declined')).toBeVisible();

    // The builder suggests the values of the column of a filter, and writes the condition.
    await page.getByLabel('Value', { exact: true }).click();
    await page.getByRole('option', { name: 'checkout' }).click();
    await expect(page.getByLabel('ClickHouse Query written by the builder')).toContainText(
      "AND ServiceName = 'checkout'",
    );
    await page.getByRole('button', { name: 'Run Query' }).click();
    await expect
      .poll(() => statements.some((sql) => /^SELECT Timestamp, Body.*AND ServiceName = 'checkout'/s.test(sql)))
      .toBe(true);
    expect(statements.join('\n')).not.toContain('$__');

    // The statement of the builder can be edited as SQL.
    await page.getByRole('button', { name: 'SQL', exact: true }).click();
    await expect(page.getByLabel('ClickHouse Query', { exact: true })).toContainText("AND ServiceName = 'checkout'");
    await expect(page.getByText('A log query returns a time column')).toBeVisible();
  });
});
