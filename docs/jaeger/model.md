# Jaeger plugins data model

This document describes the data models used by Jaeger plugins in Perses.

## JaegerDatasource

The `JaegerDatasource` plugin provides configuration for connecting to a Jaeger instance. Either `directUrl` or `proxy` must be set.

### YAML Specification

```yaml
kind: "JaegerDatasource"
spec:
  # Direct URL to the Jaeger query service, called from the browser
  directUrl: <url> # Optional

  # HTTP proxy configuration for accessing Jaeger through Perses server
  proxy: <HTTP Proxy specification> # Optional
```

### HTTP Proxy specification

See [common plugin definitions](https://perses.dev/perses/docs/plugins/common/#http-proxy-specification).

### Example

```yaml
apiVersion: v1
kind: Datasource
metadata:
  name: jaeger-production
  project: observability
spec:
  default: false
  plugin:
    kind: JaegerDatasource
    spec:
      directUrl: "http://jaeger.example.com:16686"
```

## JaegerTraceQuery

Perses currently supports one kind of query for Jaeger: `JaegerTraceQuery`. It either gets a single trace by its ID, or searches the traces of a service.

```yaml
kind: "JaegerTraceQuery"
spec:
  # Optional datasource selector. If not provided, the default JaegerDatasource is used
  # See the documentation about datasources to understand selection
  datasource: <Jaeger Datasource selector> # Optional

  # ID of the trace to get, 16 or 32 hexadecimal characters
  # When set, the search fields below are ignored
  traceId: <string> # Optional

  # Search fields
  # Service of the traces to search, required when traceId is not set
  service: <string> # Optional
  operation: <string> # Optional
  # Kind of the spans to search: internal, server, client, producer or consumer
  # Needs Jaeger 2.19 or later, older releases ignore it
  spanKind: <string> # Optional
  # JSON object of the tags (span attributes) to match, with string, number or boolean values
  # Needs Jaeger 2.19 or later, older releases ignore it
  tags: <string> # Optional
  # Duration bounds of the matching spans, e.g. 50ms or 5s
  minDuration: <string> # Optional
  maxDuration: <string> # Optional
  # Maximum number of traces returned by the search, 20 by default
  limit: <number> # Optional
```

A search looks for the traces that started in the time range of the dashboard. When more traces match it than the `limit`, a notice tells that not all matching traces are displayed.

The text fields can contain [variables](https://perses.dev/perses/docs/concepts/variable/#using-variables).

### Examples

Search the traces of the `frontend` service in which a `GET /api/cart` server span took more than 100ms and answered with a 500 status code (the span kind and tags filters need Jaeger 2.19 or later):

```yaml
kind: JaegerTraceQuery
spec:
  datasource:
    kind: JaegerDatasource
    name: jaeger-production
  service: frontend
  operation: GET /api/cart
  spanKind: server
  tags: '{"http.status_code": 500}'
  minDuration: 100ms
  limit: 50
```

Get a trace by its ID, here given by a `traceId` variable:

```yaml
kind: JaegerTraceQuery
spec:
  traceId: $traceId
```

## Jaeger Datasource selector

!!! note
    See [Selecting / Referencing a Datasource](https://github.com/perses/perses/blob/main/docs/api/datasource.md#selecting--referencing-a-datasource)

```yaml
kind: "JaegerDatasource"
# The name of the datasource regardless its level
name: <string> # Optional
```
