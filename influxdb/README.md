# InfluxDB Plugin

Query [InfluxDB](https://www.influxdata.com/) from Perses dashboards and the explorer.

It provides the `InfluxDBDatasource` datasource, the `InfluxDBTimeSeriesQuery` query and the InfluxDB explorer.

| Server       | Datasource `version` | Query languages         | InfluxDB API                           |
|--------------|----------------------|-------------------------|----------------------------------------|
| InfluxDB 1.x | `v1`                 | InfluxQL                | `GET /query`                           |
| InfluxDB 2.x | `v3`                 | Flux, InfluxQL          | `POST /api/v2/query`, `GET /query`     |
| InfluxDB 3   | `v3`                 | SQL (default), InfluxQL | `POST /api/v3/query_sql`, `GET /query` |

InfluxDB 3 has no Flux. See [docs/influxdb](../docs/influxdb/README.md) for the
[data model](../docs/influxdb/model.md) with macros, variables and examples, and the Go SDK.

## Development

See [CONTRIBUTING.md](./CONTRIBUTING.md).

Besides Node.js, building and testing this plugin needs Go: InfluxQL is checked with the parser of InfluxDB, which
`npm run wasm` compiles to WebAssembly (`dev`, `build` and `test` run it).
