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
	"fmt"

	influxdbDatasource "github.com/perses/plugins/influxdb/sdk/go/datasource"
)

func Query(expr string) Option {
	return func(builder *Builder) error {
		builder.Query = expr
		return nil
	}
}

func Datasource(datasourceName string) Option {
	return func(builder *Builder) error {
		sel, err := influxdbDatasource.Selector(datasourceName)
		if err != nil {
			return err
		}
		builder.Datasource = sel
		return nil
	}
}

func QueryLanguage(language Language) Option {
	return func(builder *Builder) error {
		switch language {
		case InfluxQL, SQL, Flux:
			builder.QueryLanguage = language
			return nil
		default:
			return fmt.Errorf("unknown query language %q", language)
		}
	}
}

func SeriesNameFormat(format string) Option {
	return func(builder *Builder) error {
		builder.SeriesNameFormat = format
		return nil
	}
}

// TimeColumn names the column holding the timestamps (SQL only).
func TimeColumn(column string) Option {
	return func(builder *Builder) error {
		builder.TimeColumn = column
		return nil
	}
}

// ValueColumns chooses the columns becoming series (InfluxQL and SQL).
func ValueColumns(columns ...string) Option {
	return func(builder *Builder) error {
		builder.ValueColumns = columns
		return nil
	}
}

// LabelColumns chooses the columns splitting the series (InfluxQL and SQL).
func LabelColumns(columns ...string) Option {
	return func(builder *Builder) error {
		builder.LabelColumns = columns
		return nil
	}
}

// MinStep sets the lower bound of the query interval, in seconds.
func MinStep(seconds int) Option {
	return func(builder *Builder) error {
		if seconds <= 0 {
			return fmt.Errorf("min step must be positive, got %d", seconds)
		}
		builder.MinStep = seconds
		return nil
	}
}
