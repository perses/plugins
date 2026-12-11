# Plugin Module: loki

### How to install

This plugin requires react and react-dom 18 or 19.

Install peer dependencies:

```bash
npm install react@18 react-dom@18 # or react@19 react-dom@19
```

Install the plugin:

```bash
npm install @perses-dev/loki
```

## MCP tools

The Go package [`sdk/go/mcptools`](./sdk/go/mcptools) provides the Loki toolset of the [Perses MCP server](https://github.com/perses/mcp-server): read-only tools that discover the log streams of the Loki datasources through the Perses proxy, with compact results for LLMs.

| Tool                            | Description                                        |
|---------------------------------|----------------------------------------------------|
| `perses_list_loki_label_names`  | List stream label names                            |
| `perses_list_loki_label_values` | List the values of a stream label                  |
| `perses_top_loki_streams`       | Rank streams by log entry count over a time window |

The MCP server registers this toolset (resource `loki`) and resolves the datasource of each call. [`sdk/go/client`](./sdk/go/client) is the Go client of the Loki API that the tools use. Both packages are built on the toolset contract of [`github.com/perses/mcp-server/sdk`](https://github.com/perses/mcp-server/tree/main/sdk).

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
