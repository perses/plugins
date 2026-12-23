# SQL plugin models

This documentation provides the definition of the different plugins related to SQL databases.

## SQLDatasource

```yaml
kind: "SQLDatasource"
spec:
  proxy:
    kind: "SQLProxy"
    spec: <SQL Proxy specification>
```

### SQL Proxy specification

```yaml
driver: <enum = "postgres" | "mysql" | "mariadb">

# Address of the database, as `hostname:port`
host: <string>

# Name of the database
database: <string>

# Name of the Secret holding the credentials and, optionally, the TLS config
secret: <string> # Optional

# Only with the postgres driver
postgres: <PostgreSQL specification> # Optional

# Only with the mysql driver
mysql: <MySQL specification> # Optional

# Only with the mariadb driver
mariadb: <MySQL specification> # Optional
```

#### PostgreSQL specification

```yaml
# Without it, TLS is used if the server offers it
sslMode: <enum = "disable" | "allow" | "prefer" | "require" | "verify-ca" | "verify-full"> # Optional

maxConns: <int> # Optional
connectTimeout: <duration> # Optional
prepareThreshold: <int> # Optional, the SQL proxy does not use it

# Command line options sent to the server when the connection starts
options: <string> # Optional
```

#### MySQL specification

```yaml
# Parameters of the connection, such as `tls`. Without a `tls` parameter, the certificate of the server is verified.
params:
  <string>: <string> # Optional

maxAllowedPacket: <int> # Optional
timeout: <duration> # Optional
readTimeout: <duration> # Optional
writeTimeout: <duration> # Optional
```

### Example

```yaml
kind: "Datasource"
metadata:
  name: "metrics"
  project: "analytics"
spec:
  default: true
  plugin:
    kind: "SQLDatasource"
    spec:
      proxy:
        kind: "SQLProxy"
        spec:
          driver: "postgres"
          host: "postgres.example.com:5432"
          database: "metrics"
          secret: "metrics-reader"
          postgres:
            sslMode: "verify-full"
```

## SQLTimeSeriesQuery

```yaml
kind: "SQLTimeSeriesQuery"
spec:
  datasource: <SQL Datasource selector> # Optional

  # The SQL statement. It can use dashboard variables and the macros $__timeFilter(column), $__timeFrom, $__timeTo,
  # $__interval and $__interval_ms.
  query: <string>

  # Column of the result holding the time. Detected from the names and types of the columns when not set.
  timeColumn: <string> # Optional

  # How the time column stores its values, which is also how the time macros are written
  timeFormat: <enum = "iso8601" | "unix" | "unix_ms" | default = "iso8601"> # Optional

  # Lower bound, in seconds, of the interval behind $__interval
  minStep: <int> # Optional

  # Columns turned into series. When not set, every column that is not a label, a date or a time.
  valueColumns:
    - <string> # Optional

  # Columns splitting the series. The text and boolean columns when not set.
  labelColumns:
    - <string> # Optional
```

### SQL Datasource selector

```yaml
kind: "SQLDatasource"

# Name of the datasource. The default SQLDatasource is used when not set.
name: <string> # Optional
```

A [variable](https://perses.dev/perses/docs/concepts/variable/) such as `"$datasource"` can name the datasource too.

### Example

```yaml
kind: "TimeSeriesQuery"
spec:
  plugin:
    kind: "SQLTimeSeriesQuery"
    spec:
      datasource:
        kind: "SQLDatasource"
        name: "metrics"
      query: "SELECT timestamp AS time, host, cpu_percent FROM system_metrics WHERE $__timeFilter(timestamp)"
```
