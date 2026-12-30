# IoTDB plugin for Perses

The IoTDB plugin queries Apache IoTDB 2.x through its REST API. It provides a datasource and a time series query
plugin for the table model.

## Datasource setup

The IoTDB REST service must be enabled (`enable_rest_service=true`). Point the datasource at it; its default port is
`18080`. With a proxy, allow `POST /rest/table/v1/query` and `GET /ping` (used by the health check). Store the IoTDB
credentials in a Perses Secret
referenced by the proxy; the plugin sends `Content-Type: application/json` and the proxy injects the Basic
authentication. Use a read-only IoTDB user for dashboards.

```yaml
kind: GlobalDatasource
metadata:
  name: iotdb
spec:
  default: true
  plugin:
    kind: IoTDBDatasource
    spec:
      proxy:
        kind: HTTPProxy
        spec:
          url: "http://iotdb.example.com:18080"
          allowedEndpoints:
            - endpointPattern: "/rest/table/v1/query"
              method: "POST"
            - endpointPattern: "/ping"
              method: "GET"
          secret: "iotdb_secret"
```

The secret contains the Basic Auth credentials of the IoTDB user:

```yaml
kind: GlobalSecret
metadata:
  name: iotdb_secret
spec:
  basicAuth:
    username: "root"
    password: "root"
```

## Time series queries

Time series queries run SQL against the IoTDB table model. The query must return a `time` column (or another
`TIMESTAMP` column) plus the columns to chart. Number-typed and boolean columns are values; every other column is a
label and splits the rows into series. Use `{start}` and `{end}` to filter on the dashboard time range, and set the
IoTDB database with the `database` field or qualify table names in the SQL.

```yaml
kind: TimeSeriesQuery
spec:
  plugin:
    kind: IoTDBTimeSeriesQuery
    spec:
      database: "factory"
      query: |
        SELECT time, device, temperature, humidity
        FROM sensor
        WHERE time >= {start} AND time <= {end}
        ORDER BY time ASC
```

Use `labelColumns` to keep a numeric tag as a label instead of a value. The result rows are grouped by their label
values into one series per value column and label set. Null or non-numeric values become gaps. Series are ordered by
their labels and capped at 1000.

## Development

Run `npm install` at the plugin repository root, then use `npm run dev -w iotdb` to start the plugin dev server or
`npm run build -w iotdb` to build it.
