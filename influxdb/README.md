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

## MCP tools

The Go package `sdk/go/mcptools` provides the tools of the InfluxDB datasources for the
[Perses MCP server](https://github.com/perses/mcp-server). The datasource needs a proxy.

| Tool | What it does |
|------|--------------|
| `perses_list_influxdb_measurements` | Lists the measurements |
| `perses_list_influxdb_field_keys` | Lists the fields of a measurement, with their types |
| `perses_list_influxdb_tag_keys` | Lists the tag keys of a measurement |
| `perses_list_influxdb_tag_values` | Lists the values of a tag |
| `perses_query_influxdb` | Runs an InfluxQL or SQL (InfluxDB 3) query |

The discovery tools use InfluxQL, so InfluxDB 2.x needs a
[database and retention policy mapping](https://docs.influxdata.com/influxdb/v2/reference/api/influxdb-1x/dbrp/) for
the bucket. There is no Flux, because a Flux query can write.

When InfluxDB 1.x cuts a result at its `max-row-limit` between two series, it does not say so, and neither do the
tools.

InfluxQL queries are refused unless they only read, as the parser of InfluxDB 1.x understands them. This guards
against mistakes and is not a security boundary: give the datasource a read-only user or token.

## Development

See [CONTRIBUTING.md](./CONTRIBUTING.md).

Besides Node.js, building and testing this plugin needs Go: InfluxQL is checked with the parser of InfluxDB, which
`npm run wasm` compiles to WebAssembly (`dev`, `build` and `test` run it).
