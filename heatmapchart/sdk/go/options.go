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

package heatmap

import (
	"fmt"

	"github.com/perses/perses/go-sdk/common"
)

func YAxisFormat(format common.Format) Option {
	return func(builder *Builder) error {
		builder.YAxisFormat = &format
		return nil
	}
}

func CountFormat(format common.Format) Option {
	return func(builder *Builder) error {
		builder.CountFormat = &format
		return nil
	}
}

func ShowVisualMap(show bool) Option {
	return func(builder *Builder) error {
		builder.ShowVisualMap = show
		return nil
	}
}

func Min(min float64) Option {
	return func(builder *Builder) error {
		builder.Min = &min
		return nil
	}
}

func Max(max float64) Option {
	return func(builder *Builder) error {
		builder.Max = &max
		return nil
	}
}

func WithLogBase(logBase uint) Option {
	return func(builder *Builder) error {
		if logBase != 2 && logBase != 10 {
			return fmt.Errorf("invalid log base %d: want 2 or 10", logBase)
		}
		builder.LogBase = logBase
		return nil
	}
}
