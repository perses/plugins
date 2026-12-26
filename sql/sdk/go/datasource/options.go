// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

package datasource

import (
	datasourceSQL "github.com/perses/spec/go/datasource/proxy/sql"
)

func connection(driver datasourceSQL.Driver, host string, database string) Option {
	return func(builder *Builder) error {
		builder.Proxy.Spec.Driver = driver
		builder.Proxy.Spec.Host = host
		builder.Proxy.Spec.Database = database
		builder.Proxy.Spec.MySQL = nil
		builder.Proxy.Spec.MariaDB = nil
		builder.Proxy.Spec.Postgres = nil
		return nil
	}
}

// Postgres connects to a PostgreSQL database. The config is optional.
func Postgres(host string, database string, config *datasourceSQL.PostgresConfig) Option {
	return func(builder *Builder) error {
		if err := connection(datasourceSQL.DriverPostgreSQL, host, database)(builder); err != nil {
			return err
		}
		builder.Proxy.Spec.Postgres = config
		return nil
	}
}

// MySQL connects to a MySQL database. The config is optional.
func MySQL(host string, database string, config *datasourceSQL.MySQLConfig) Option {
	return func(builder *Builder) error {
		if err := connection(datasourceSQL.DriverMySQL, host, database)(builder); err != nil {
			return err
		}
		builder.Proxy.Spec.MySQL = config
		return nil
	}
}

// MariaDB connects to a MariaDB database. The config is optional.
func MariaDB(host string, database string, config *datasourceSQL.MySQLConfig) Option {
	return func(builder *Builder) error {
		if err := connection(datasourceSQL.DriverMariaDB, host, database)(builder); err != nil {
			return err
		}
		builder.Proxy.Spec.MariaDB = config
		return nil
	}
}

// Secret names the secret holding the credentials and the TLS config of the database.
func Secret(name string) Option {
	return func(builder *Builder) error {
		builder.Proxy.Spec.Secret = name
		return nil
	}
}
