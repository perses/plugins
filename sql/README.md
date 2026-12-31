# SQL Plugin

A SQL datasource plugin for Perses that supports multiple SQL databases with interactive querying capabilities.

## Supported Databases

- **PostgreSQL** (with TimescaleDB support)
- **MySQL**
- **MariaDB**

## Features

- **SQL Datasource**: Configure connections to SQL databases via Perses proxy
- **Time Series Queries**: Query time-series data with automatic visualization
- **Explore Mode**: Interactive SQL query builder with Table and Graph views (Prometheus-style)
- **SQL Macros**: Use `$__timeFilter`, `$__timeFrom`, `$__timeTo`, `$__interval` in queries
- **Multi-Database Support**: Connect to PostgreSQL, MySQL, and MariaDB
- **TLS/SSL Support**: Secure connections with customizable SSL modes and certificate management
- **Secret Management**: Store credentials securely using Perses secrets
- **Server-side Execution**: The Perses backend proxy runs the queries, read-only, so the browser never sees the credentials

## Installation

This plugin is part of the Perses plugins monorepo. Install dependencies:

```bash
cd perses/plugins/sql
npm install
```

## Usage

### Creating a SQL Datasource

1. Navigate to **Configuration → Datasources** in Perses UI
2. Click **Add Datasource**
3. Select **SQL Datasource**
4. Configure:
   - **Driver**: Choose database type (PostgreSQL, MySQL, or MariaDB)
   - **Host**: Database host and port (e.g., `localhost:5432`)
   - **Database**: Database name
   - **Secret**: Select a secret containing credentials (BasicAuth)
   - **SSL Mode** (PostgreSQL): `disable`, `allow`, `prefer` (default), `require`, `verify-ca`, or `verify-full`
   - **TLS Certificates** (optional): CA cert, client cert, client key

### TLS with MySQL and MariaDB

Without a TLS config in the secret, the proxy requires TLS and verifies the server certificate. To connect to a
database without TLS, such as the local test containers, choose **Disabled** under **TLS** in the datasource editor.
This sets the `tls` parameter:

```json
{ "driver": "mariadb", "mariadb": { "params": { "tls": "false" } } }
```

### Using the Explore Mode

1. Navigate to **Explore** in Perses UI
2. Select **SQL Explorer**
3. Choose your SQL datasource
4. Write your SQL query in the editor
5. Switch between **Table** and **Graph** views
6. Click **Run Query** to execute

The **Table** view shows the result as the database returns it, with all its columns, so it also works for queries
without a time column. The **Graph** view needs one.

Example query:

```sql
SELECT 
  timestamp AS time,
  cpu_percent AS value,
  host
FROM system_metrics
WHERE $__timeFilter(timestamp)
ORDER BY timestamp DESC
LIMIT 100
```

### Time Series Queries in Dashboards

Add a panel to your dashboard:

1. **Add Panel**
2. Select **Query Type**: Time Series Query
3. Select **Plugin**: SQL Time Series Query
4. Select **Datasource**: Your SQL datasource
5. Write your query, which runs once you leave the field or press Ctrl+Enter (Cmd+Enter on macOS):

```sql
-- TimescaleDB, which provides time_bucket()
SELECT 
  time_bucket('$__interval seconds', timestamp) AS time,
  host AS label,
  AVG(cpu_percent) AS value
FROM system_metrics
WHERE $__timeFilter(timestamp)
GROUP BY time, host
ORDER BY time
```

```sql
-- MySQL and MariaDB
SELECT
  FROM_UNIXTIME(FLOOR(UNIX_TIMESTAMP(timestamp) / $__interval) * $__interval) AS time,
  host,
  AVG(cpu_percent) AS value
FROM system_metrics
WHERE $__timeFilter(timestamp)
GROUP BY time, host
ORDER BY time
```

### Available SQL Macros

The plugin automatically replaces these macros in your queries:

- **`$__timeFilter(column)`**: Generates `column BETWEEN 'start' AND 'end'`. Instead of a column, it also takes an expression such as `COALESCE(updated_at, created_at)`
- **`$__timeFrom`**: Start timestamp of the time range
- **`$__timeTo`**: End timestamp of the time range
- **`$__interval`**: Calculated interval in seconds (for time bucketing): a thousandth of the time range, at least
  one second and at least the **Min Step** of the query
- **`$__interval_ms`**: Calculated interval in milliseconds

Example with macros:

```sql
SELECT 
  time_bucket('$__interval seconds', created_at) AS time,
  category,
  COUNT(*) AS count
FROM transactions
WHERE $__timeFilter(created_at)
  AND status = 'completed'
GROUP BY time, category
ORDER BY time
```

With a time range of one hour, it gets transformed to:

```sql
SELECT 
  time_bucket('3 seconds', created_at) AS time,
  category,
  COUNT(*) AS count
FROM transactions
WHERE created_at BETWEEN '2026-01-25T10:00:00.000Z' AND '2026-01-25T11:00:00.000Z'
  AND status = 'completed'
GROUP BY time, category
ORDER BY time
```

## Dashboard Variables

Variables are replaced before the macros, so they can also name a column, as in `$__timeFilter($column)`.

| Query                   | Value of the variable | Sent to the database        |
|-------------------------|-----------------------|-----------------------------|
| `host = '$host'`        | `O'Brien`             | `host = 'O''Brien'`         |
| `host IN ($host)`       | `web-1` and `web-2`   | `host IN ('web-1','web-2')` |
| `ORDER BY ${order:raw}` | `cpu DESC`            | `ORDER BY cpu DESC`         |

A single value is inserted without quotes and with its quotes escaped (on MySQL and MariaDB its backslashes too). The
values of a variable that allows several are quoted, so do not add quotes around it. A [format](https://perses.dev/perses/docs/concepts/variable/#variables-interpolation) such as
`${name:raw}`, and the custom value of **All**, are inserted as they are. Escaping keeps queries valid; it is not a
security boundary, as anybody who may query the datasource can send any query. Restrict the database user instead.

## Query Requirements

### For Time Series Visualization

Your query must return:
- **Time column**: Preferably named `time`. Without the **Time Column** option, the first of these is used: a column
  named `time`, `timestamp`, `datetime`, `date`, `created_at` or `updated_at`, a column of a date or time type, or a
  column whose name contains one of those words
- **Value columns**: Every numeric column becomes a series, named after the column
- **Label columns** (optional): Every text or boolean column splits the series by its values, so selecting `host`
  next to `cpu` gives `cpu{host="server-1"}`, `cpu{host="server-2"}`, and so on

Date and time columns besides the time column are left out, unless named in `labelColumns` or `valueColumns`.

Rows do not have to be evenly spaced. The chart draws one value per step, which follows the typical spacing of the
rows and is never shorter than the query interval. When several rows of a series fall into one step, only the last of
them is kept. Tables list every row, but charts, and panels calculating from the series such as Stat or Gauge, only see
the kept ones. Aggregate in the query, as in the examples above, to choose how rows are combined. Filter on the time
range: rows from before it are reduced to the latest one, drawn at its start.

A chart with several queries draws them on one grid, on which the rows of a sparser query are not next to each other.
Enable **Connect Nulls** in the panel settings to see them. The graph of the SQL Explorer always connects them, so it
does not show gaps in the data.

Set `labelColumns` or `valueColumns` in the query JSON to choose the columns yourself, for example to use a numeric
column as a label. A value column without any number is left out.

### Supported Time Formats

Choose the **Time Format** of the query to match your time column. The time macros are written in the same format.
Date and time values without a time zone, such as a `DATETIME` of MySQL or MariaDB, are read as UTC. Store them in UTC,
and keep the database server on UTC if you filter a `TIMESTAMP` column of MySQL or MariaDB.

| Time Format         | Column values          | `$__timeFrom` becomes        |
|---------------------|------------------------|------------------------------|
| Date and time       | `2026-01-25T10:00:00Z` | `'2026-01-25T10:00:00.000Z'` |
| Unix (seconds)      | `1769335200`           | `1769335200`                 |
| Unix (milliseconds) | `1769335200000`        | `1769335200000`              |

## Database-Specific Features

### PostgreSQL / TimescaleDB

- `time_bucket()` for time aggregation, if TimescaleDB is installed
- SSL modes: `disable`, `allow`, `prefer`, `require`, `verify-ca`, `verify-full`
- Advanced connection options via PostgreSQL config

### MySQL / MariaDB

- Standard SQL queries
- TLS/SSL support
- Connection, read and write timeouts

## MCP tools

The Go package `sdk/go/mcptools` provides the tools of the SQL datasources for the
[Perses MCP server](https://github.com/perses/mcp-server). The datasource needs a SQL proxy.

| Tool | What it does |
|------|--------------|
| `perses_list_sql_tables` | Lists the tables and views |
| `perses_describe_sql_table` | Lists the columns of a table, with their types |
| `perses_query_sql` | Runs a read-only query and returns up to 1000 rows |

`perses_query_sql` sends the query as it is. The read-only checks of the SQL proxy
[are not a security boundary](https://github.com/perses/perses/blob/main/docs/concepts/proxy.md#read-only-queries): a
function such as `dblink_exec` can still write. Give the database user of the datasource only the permissions it needs.
The `limit` of the tool only shortens the result: the database runs the whole query and Perses reads all its rows, so
add a `LIMIT` to large queries.

PostgreSQL materialized views are not listed nor described, but `perses_query_sql` can read them.
Dashboard macros and variables are not available in `perses_query_sql`. As in dashboards, a query that fails only
returns "internal server error": the reason is in the logs of the Perses server.

## Development

### Prerequisites

- Node.js >= 24
- npm >= 11
- Docker (for test databases)

### Setup

```bash
# Install dependencies
npm install

# Start test databases
make db-up

# Run tests
npm test

# Type checking
npm run type-check

# Start development server
percli plugin start .
```

### Upgrading the test databases

The volumes of the test databases outlive the containers. After a change of the image versions, remove them with
`make db-clean` and start again. The data is generated on the first start.

### Testing

```bash
# Run all tests
npm test

# Start test databases
make db-up

# Verify test data
make verify-all

# Stop databases
make db-down
```

## Architecture

- **Frontend** (TypeScript/React): Datasource editor, query editor, explore mode
- **Backend** (Go): SQL proxy in Perses core (`internal/api/impl/proxy/`)
- **Schemas** (CUE): Configuration validation

All database connections and query execution happen server-side via the Perses backend proxy for security.

## Examples

See `test-data/` directory for sample database schemas and queries:
- `test-data/postgres/` - PostgreSQL with TimescaleDB examples
- `test-data/mysql/` - MySQL examples
- `test-data/mariadb/` - MariaDB examples

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

## License

Apache License 2.0
