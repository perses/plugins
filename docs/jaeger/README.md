---
tags:
  - datasource
---

# Jaeger plugins

The Jaeger package includes two plugins that provide support for [Jaeger](https://www.jaegertracing.io/) distributed tracing in Perses: a datasource and a trace query.

## Datasource (`JaegerDatasource`)

The Jaeger datasource enables connection between Perses and your Jaeger instance. The trace query calls the Jaeger query API v3 through it: `/api/v3/traces` to search the traces, `/api/v3/traces/{traceId}` to get a trace by ID, and `/api/v3/services` and `/api/v3/operations` to suggest the services and the operations in the query editor.

It supports the [proxy](https://perses.dev/perses/docs/concepts/proxy/) feature of Perses that allows to restrict the access to your data source. The proxy configuration prefilled by the datasource editor allows the endpoints used by the plugin:

```yaml
proxy:
  kind: HTTPProxy
  spec:
    url: http://jaeger:16686
    allowedEndpoints:
      - endpointPattern: /api/v3/traces
        method: GET
      - endpointPattern: /api/v3/services
        method: GET
      - endpointPattern: /api/v3/operations
        method: GET
```

The plugin has been tested with Jaeger 2.10 to 2.22. Filtering the search by tags or span kind needs Jaeger 2.19 or later, older releases ignore these filters. Jaeger 1.x is not supported. See the [compatibility notes](https://github.com/perses/plugins/blob/main/jaeger/README.md#compatibility) of the plugin for the details, and for the datasources saved with the endpoints of the former API.

See also technical docs related to this plugin:

- [Data model](./model.md#jaegerdatasource)
- [Dashboard-as-Code Go lib](./go-sdk/datasource.md)

## Query (`JaegerTraceQuery`)

The Jaeger trace query plugin gets distributed tracing data from your Jaeger instance, in one of two ways:

- **Trace lookup**: with a trace ID, it gets this trace, for example to display its spans in a Tracing Gantt Chart panel.
- **Trace search**: with a service, it searches the traces of this service that started in the time range of the dashboard, and can filter them by operation, span kind, tags and duration. The results can be displayed in a Trace Table or a Scatter Chart panel. A search returns 20 traces by default, and a notice tells when more traces match it.

All the text fields of the query can contain [variables](https://perses.dev/perses/docs/concepts/variable/#using-variables).

See also technical docs related to this plugin:

- [Data model](./model.md#jaegertracequery)
- [Dashboard-as-Code Go lib](./go-sdk/query.md)
