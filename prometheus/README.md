# Prometheus Plugin

### How to install

This plugin requires react and react-dom 18 or 19.

Install peer dependencies:

```bash
npm install react@18 react-dom@18 # or react@19 react-dom@19
```

Install the plugin:

```bash
npm install @perses-dev/prometheus-plugin
```

## MCP tools

The Go package [`sdk/go/mcptools`](./sdk/go/mcptools) provides the Prometheus toolset of the [Perses MCP server](https://github.com/perses/mcp-server): read-only tools that discover and query the metrics of the Prometheus datasources through the Perses proxy, with compact results for LLMs.

| Tool                                    | Description                                 |
|-----------------------------------------|---------------------------------------------|
| `perses_list_prometheus_metric_names`   | List metric names                           |
| `perses_list_prometheus_label_names`    | List label names                            |
| `perses_list_prometheus_label_values`   | List the values of a label                  |
| `perses_get_prometheus_metric_metadata` | Get the type, help and unit of metrics      |
| `perses_query_prometheus`               | Run a PromQL query and get a compact result |

The MCP server registers this toolset (resource `prometheus`) and resolves the datasource of each call. [`sdk/go/client`](./sdk/go/client) is the Go client of the Prometheus API that the tools use. Both packages are built on the toolset contract of [`github.com/perses/mcp-server/sdk`](https://github.com/perses/mcp-server/tree/main/sdk).

## Development

### Setup

Install dependencies:

```bash
npm install
```

### Get Started

Start the dev server:

```bash
npm run dev
```

Build the plugin for distribution:

```bash
npm run build
```
