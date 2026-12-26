# SQL Datasource Go SDK

## Constructor

```golang
import "github.com/perses/plugins/sql/sdk/go/datasource"

var options []datasource.Option
datasource.SQL(options...)
```

One of `Postgres`, `MySQL` or `MariaDB` is required.

## Default options

- None

## Available options

#### Postgres

```golang
import (
	"github.com/perses/plugins/sql/sdk/go/datasource"
	"github.com/perses/spec/go/datasource/proxy/sql"
)

datasource.Postgres("db.example.com:5432", "metrics", &sql.PostgresConfig{SSLMode: sql.SSLModeVerifyFull})
```

Connect to a PostgreSQL database. The config is optional and can be `nil`.

#### MySQL

```golang
import (
	"github.com/perses/plugins/sql/sdk/go/datasource"
	"github.com/perses/spec/go/datasource/proxy/sql"
)

datasource.MySQL("db.example.com:3306", "metrics", &sql.MySQLConfig{Timeout: "10s"})
```

Connect to a MySQL database. The config is optional and can be `nil`.

#### MariaDB

```golang
import "github.com/perses/plugins/sql/sdk/go/datasource"

datasource.MariaDB("db.example.com:3306", "metrics", nil)
```

Connect to a MariaDB database. It takes the same config as MySQL.

#### Secret

```golang
import "github.com/perses/plugins/sql/sdk/go/datasource"

datasource.Secret("db-secret")
```

Name the secret holding the credentials and the TLS config of the database.

## Example

```golang
package main

import (
	"github.com/perses/perses/go-sdk/dashboard"

	sqlDs "github.com/perses/plugins/sql/sdk/go/datasource"
)

func main() {
	dashboard.New("SQL Dashboard",
		dashboard.AddDatasource("metrics", sqlDs.SQL(
			sqlDs.Postgres("db.example.com:5432", "metrics", nil),
			sqlDs.Secret("db-secret"),
		)),
	)
}
```
