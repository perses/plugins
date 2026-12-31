# IoTDB plugin models

This documentation provides the definition of the different plugins related to IoTDB.

## IoTDBDatasource

IoTDB as a datasource is an HTTP server, so it is defined with an HTTP config.

```yaml
kind: "IoTDBDatasource"
spec:
  # It is the url of the datasource.
  # Leave it empty if you don't want to access the datasource directly from the UI.
  # You should define a proxy if you want to access the datasource through the Perses' server.
  directUrl: <url> # Optional

  # It is the http configuration that will be used by the Perses' server to redirect to the datasource any query sent by the UI.
  proxy: <HTTP Proxy specification> # Optional
```

### HTTP Proxy specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#http-proxy-specification).

The proxy must allow `POST /rest/table/v1/query`. Allow `GET /ping` too for the client health check, which passes only
when it answers with a 2xx status and a JSON body with `code: 200`. The editor's Test connection button checks
reachability only, not credentials.

Store the IoTDB credentials in a secret defining `basicAuth` or `authorization`, and reference it with the proxy
`secret` field. Perses applies the credentials on the server and removes the Authorization header sent by the browser.

### Example

A simple IoTDB datasource would be

```yaml
kind: "Datasource"
metadata:
  name: "IoTDBMain"
  project: "observability"
spec:
  default: true
  plugin:
    kind: "IoTDBDatasource"
    spec:
      directUrl: "http://iotdb.example.com:18080"
```

A proxied one with a shared account:

```yaml
kind: "Datasource"
metadata:
  name: "IoTDBMain"
  project: "observability"
spec:
  default: true
  plugin:
    kind: "IoTDBDatasource"
    spec:
      proxy:
        kind: "HTTPProxy"
        spec:
          url: "https://iotdb.example.com:18080"
          allowedEndpoints:
            - endpointPattern: "/rest/table/v1/query"
              method: "POST"
            - endpointPattern: "/ping"
              method: "GET"
          secret: "iotdb_secret_config"
```

## IoTDBTimeSeriesQuery

Perses supports time series queries for IoTDB: `IoTDBTimeSeriesQuery`.

```yaml
kind: "IoTDBTimeSeriesQuery"
spec:
  # `query` is the SQL expression for time series data. It must return a `time` column; number-typed and boolean
  # columns are values and every other column is a label that splits the rows into series.
  query: <string>

  # `datasource` is a datasource selector. If not provided, the default IoTDBDatasource is used.
  # See the documentation about the datasources to understand how it is selected.
  datasource: <IoTDB Datasource selector> # Optional

  # `database` is the IoTDB database sent with the REST request. Leave it unset when the SQL qualifies the table names.
  database: <string> # Optional

  # `labelColumns` are columns to treat as labels instead of values, for example numeric tags.
  labelColumns: [<string>] # Optional
```

- See [IoTDB Datasource selector](#iotdb-datasource-selector)

### Time range variables

Time series queries can use either Perses built-in time range variables in the SQL expression or the `{start}` and
`{end}` placeholders. The placeholders are replaced with UTC timestamp literals when the query runs. You do not need to
create these variables manually.

See also [Perses variable syntax](https://perses.dev/perses/docs/concepts/variable/#using-variables).

### Example

A time series query with a daily aggregation:

```yaml
kind: "TimeSeriesQuery"
spec:
  plugin:
    kind: "IoTDBTimeSeriesQuery"
    spec:
      database: "factory"
      query: |
        SELECT time, device, avg(temperature) AS temperature
        FROM sensor
        WHERE time >= {start} AND time <= {end}
        GROUP BY time, device
        ORDER BY time ASC
```

The plugin requests at most 10,000 rows per query; the panel shows a warning when the result reaches that limit.
Series are grouped by their label values, and null or non-numeric values become gaps. Series are capped at 1,000.
Timestamps returned by IoTDB as milliseconds, microseconds or nanoseconds are converted to epoch milliseconds.

## Shared definitions

### IoTDB Datasource selector

!!! note
See [Selecting / Referencing a Datasource](https://github.com/perses/perses/blob/main/docs/api/datasource.md#selecting--referencing-a-datasource)

```yaml
kind: "IoTDBDatasource"
# The name of the datasource regardless its level
name: <string> # Optional
```
