# Contributing to the InfluxDB plugin

```bash
npm install          # at the repository root
cd influxdb
make db-up           # InfluxDB 1.8, 3 Core and 2.x with sample data
make verify          # lint, type check, tests, build
make db-clean
```

`make db-up` starts `test-data/docker-compose.yml`. All servers only listen on this machine:

| Server       | Address                 | Credentials                                                           |
|--------------|-------------------------|-----------------------------------------------------------------------|
| InfluxDB 1.8 | `http://localhost:8086` | none, database `testdb`                                               |
| InfluxDB 3   | `http://localhost:8181` | none, database `testdb`                                               |
| InfluxDB 2.x | `http://localhost:8087` | token `test-token-12345`, organization `testorg`, bucket `testbucket` |

The same servers also listen with TLS, using certificates created when they start:

| Server                                    | Address                  |
|-------------------------------------------|--------------------------|
| InfluxDB 1.8                              | `https://localhost:8186` |
| InfluxDB 3                                | `https://localhost:8182` |
| InfluxDB 2.x                              | `https://localhost:8088` |
| InfluxDB 1.8, client certificate required | `https://localhost:8187` |

To get the certificate authority, and the client certificate and key:

```bash
docker compose -f test-data/docker-compose.yml cp influxdb-v1-tls:/certs ./certs
```

Perses blocks the loopback interface in its datasource proxy: add `127.0.0.1/32` to
`datasource.proxy.allowed_networks` to reach these servers through the proxy.

The end-to-end tests are in `e2e/src/tests/influxdb`, their datasources in `e2e/src/data/influxdb`. CI runs them
against the same servers, see `.github/dev/docker-compose.ci.yml`. The TLS datasources read the certificates from
`/certs`, which Perses only allows with `security.secret_file.allowed_directories`.
