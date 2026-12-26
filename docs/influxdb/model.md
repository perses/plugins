# InfluxDB plugin models

This documentation provides the definition of the different plugins related to InfluxDB.

## InfluxDBDatasource

```yaml
kind: "InfluxDBDatasource"
spec:
  # "v1" for InfluxDB 1.x, "v3" for InfluxDB 2.x and 3
  version: <enum = "v1" | "v3">

  # Database to query, required with version "v1"
  database: <string>

  # Database (bucket) to query, required with version "v3"
  bucket: <string>

  # Only needed by Flux queries
  organization: <string> # Optional

  # Exactly one of directUrl and proxy
  directUrl: <url> # Optional
  proxy: <HTTP Proxy specification> # Optional
```

See the [HTTP proxy specification](https://perses.dev/perses/docs/api/datasource/). The proxy has to allow the endpoints
of the query languages in use:

| Query language | Endpoint                 |
|----------------|--------------------------|
| InfluxQL       | `GET /query`             |
| SQL            | `POST /api/v3/query_sql` |
| Flux           | `POST /api/v2/query`     |

### Authentication

InfluxDB 1.x accepts a Secret with `basicAuth`, InfluxDB 2.x and 3 one with `authorization` of the type `Token`.

Everyone who can edit a dashboard can run queries with these credentials, so give them **read-only** access. The plugin
rejects InfluxQL which is not a single `SELECT` (without `INTO`), `SHOW` or `EXPLAIN` statement, but whoever can reach
the datasource can send requests without the plugin, and SQL and Flux queries are not inspected.

InfluxQL is read by the parser of InfluxDB 1.x, compiled to WebAssembly and loaded with the first InfluxQL query (about
1.4 MB compressed). InfluxQL which only InfluxDB 3 understands is refused too. A `Content-Security-Policy` of the UI
must allow WebAssembly with `'unsafe-eval'`, as the default one does, or `'wasm-unsafe-eval'`.

| Server       | Protection against writes                                                                                                                                  |
|--------------|------------------------------------------------------------------------------------------------------------------------------------------------------------|
| InfluxDB 1.x | only the permissions of the user: give it `READ` on the database and nothing else. Without authentication, statements such as `DROP DATABASE` are executed |
| InfluxDB 2.x | only the permissions of the token: use a read-only token, otherwise Flux `to()` writes                                                                     |
| InfluxDB 3   | the SQL and InfluxQL query APIs refuse statements that change data or the schema                                                                           |

### TLS

With the proxy, the TLS settings of the connection belong to the Secret of the datasource, next to the credentials.
Without them, the certificate of the server has to be signed by an authority the Perses server already trusts.

```yaml
kind: "Secret"
metadata:
  name: "influxdb-reader"
  project: "monitoring"
spec:
  authorization:
    type: "Token"
    credentials: <string>
  tlsConfig:
    ca: <PEM certificate> # authority which signed the certificate of the server
    cert: <PEM certificate> # Optional, client certificate
    key: <PEM key> # Optional, key of the client certificate
    serverName: <string> # Optional, when the certificate has another name than the URL
```

InfluxDB does not verify client certificates itself: that needs a proxy in front of it which does. With `directUrl`,
the browser connects to InfluxDB, so the browser has to trust the certificate.

### Example

```yaml
kind: "Datasource"
metadata:
  name: "metrics"
  project: "monitoring"
spec:
  default: true
  plugin:
    kind: "InfluxDBDatasource"
    spec:
      version: "v3"
      bucket: "metrics"
      proxy:
        kind: "HTTPProxy"
        spec:
          url: "http://influxdb.example.com:8181"
          allowedEndpoints:
            - endpointPattern: "/api/v3/query_sql"
              method: "POST"
          secret: "influxdb-reader"
```

## InfluxDBTimeSeriesQuery

```yaml
kind: "InfluxDBTimeSeriesQuery"
spec:
  datasource: <InfluxDB Datasource selector> # Optional

  # The query. It can use dashboard variables and the macros below.
  query: <string>

  # InfluxQL with version "v1" and SQL with version "v3" when not set
  queryLanguage: <enum = "influxql" | "sql" | "flux"> # Optional

  # Legend, {{host}} is replaced by the value of the label "host"
  seriesNameFormat: <string> # Optional

  # SQL only: column of the result holding the time. "time", "_time" or the first timestamp column when not set.
  timeColumn: <string> # Optional

  # InfluxQL and SQL: columns turned into series. Every column that is not a label when not set.
  valueColumns:
    - <string> # Optional

  # InfluxQL and SQL: columns splitting the series. The text columns when not set.
  labelColumns:
    - <string> # Optional

  # Lower bound, in seconds, of the interval behind $__interval
  minStep: <int | default = 10> # Optional
```

### Macros

| Macro                      | Replaced by                                                       |
|----------------------------|-------------------------------------------------------------------|
| `$__timeFrom`, `$__timeTo` | bounds of the time range, quoted in InfluxQL and SQL              |
| `$__timeFilter(column)`    | `column >= from AND column <= to`, InfluxQL and SQL only          |
| `$__interval`              | suggested interval, at least `minStep` seconds, for example `30s` |
| `$__interval_ms`           | the same interval in milliseconds                                 |

### Variables

Dashboard variables are escaped for the place they are written to.

| Language             | One value                  | Several values                                    |
|----------------------|----------------------------|---------------------------------------------------|
| InfluxQL, in `/.../` | escaped regular expression | alternatives in a group, for `=~ /^$host$/`       |
| InfluxQL, elsewhere  | escaped, write `'$host'`   | alternatives, only useful in a regular expression |
| SQL                  | escaped, write `'$host'`   | `'a','b'`, for example `host IN ($host)`          |
| Flux                 | escaped, write `"$host"`   | `"a","b"`, for example `set: [$host]`             |

`${host:raw}` and the other formats, and the custom value of "All", are inserted without escaping.

A [variable](https://perses.dev/perses/docs/concepts/variable/) such as `"$datasource"` can name the datasource too.

### InfluxDB Datasource selector

```yaml
kind: "InfluxDBDatasource"

# Name of the datasource. The default InfluxDBDatasource is used when not set.
name: <string> # Optional
```

### Examples

```sql
-- InfluxQL
SELECT mean("value") FROM "cpu" WHERE $__timeFilter(time) GROUP BY time($__interval), "host"

-- SQL
SELECT date_bin(INTERVAL '$__interval', time) AS time, host, avg(value) AS value
FROM cpu WHERE $__timeFilter(time) GROUP BY 1, 2 ORDER BY 1
```

```flux
from(bucket: "metrics")
  |> range(start: $__timeFrom, stop: $__timeTo)
  |> filter(fn: (r) => r._measurement == "cpu" and r._field == "value")
  |> aggregateWindow(every: $__interval, fn: mean)
```

InfluxQL and Flux return a null for every empty interval, which breaks the lines of the chart. Set `minStep` to the
collection interval of the data, or use `fill(none)` in InfluxQL and `createEmpty: false` in Flux.

Flux results need the columns `_time` and `_value`.

### Large results

The browser receives and draws every row the query returns, so aggregate over long time ranges, for example with
`GROUP BY time($__interval)`. Lists of raw values, such as the Time Series Table, become slow long before charts do.

InfluxDB 1.x can be configured with a `max-row-limit`, above which it returns only the first rows. The panel and the
explorer then show a warning.
