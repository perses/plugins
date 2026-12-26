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

package timeseries

import (
	"errors"
	"fmt"

	sqlDatasource "github.com/perses/plugins/sql/sdk/go/datasource"
)

// Format is how the time column stores its values.
type Format string

const (
	TimeFormatISO8601    Format = "iso8601"
	TimeFormatUnix       Format = "unix"
	TimeFormatUnixMillis Format = "unix_ms"
)

// Query sets the SQL query.
func Query(sql string) Option {
	return func(builder *Builder) error {
		if sql == "" {
			return errors.New("query cannot be empty")
		}
		builder.Query = sql
		return nil
	}
}

// Datasource selects the SQL datasource. Without it, the default one is used.
func Datasource(datasourceName string) Option {
	return func(builder *Builder) error {
		sel, err := sqlDatasource.Selector(datasourceName)
		if err != nil {
			return err
		}
		builder.Datasource = sel
		return nil
	}
}

// MinStep sets the lower bound of the query interval, in seconds.
func MinStep(seconds int) Option {
	return func(builder *Builder) error {
		if seconds < 0 {
			return errors.New("min step cannot be negative")
		}
		builder.MinStep = seconds
		return nil
	}
}

// TimeColumn names the column holding the timestamps. Without it, the column is detected.
func TimeColumn(name string) Option {
	return func(builder *Builder) error {
		builder.TimeColumn = name
		return nil
	}
}

// LabelColumns chooses the columns splitting the series.
func LabelColumns(names ...string) Option {
	return func(builder *Builder) error {
		builder.LabelColumns = names
		return nil
	}
}

// ValueColumns chooses the columns becoming series.
func ValueColumns(names ...string) Option {
	return func(builder *Builder) error {
		builder.ValueColumns = names
		return nil
	}
}

// TimeFormat sets how the time column stores its values.
func TimeFormat(format Format) Option {
	return func(builder *Builder) error {
		switch format {
		case TimeFormatISO8601, TimeFormatUnix, TimeFormatUnixMillis:
			builder.TimeFormat = format
			return nil
		default:
			return fmt.Errorf("unknown time format %q", format)
		}
	}
}
