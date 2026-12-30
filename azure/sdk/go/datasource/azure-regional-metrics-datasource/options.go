// Copyright The Perses Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// https://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

package regionalmetricsdatasource

import (
	"github.com/perses/perses/go-sdk/http"
	"github.com/perses/spec/go/common"
	httpSpec "github.com/perses/spec/go/datasource/proxy/http"
)

func DirectURL(url string) Option {
	return func(builder *Builder) error {
		builder.DirectURL = url
		return nil
	}
}

func HTTPProxy(url string, options ...http.Option) Option {
	return func(builder *Builder) error {
		p, err := http.New(url, options...)
		if err != nil {
			return err
		}
		var defaultEndpoints = []httpSpec.AllowedEndpoint{
			{
				EndpointPattern: common.MustNewRegexp("/subscriptions/.*/metrics:getBatch"),
				Method:          "POST",
			},
		}
		p.Spec.AllowedEndpoints = append(p.Spec.AllowedEndpoints, defaultEndpoints...)
		builder.Proxy = &p.Proxy
		return nil
	}
}

// MaxRequestsPerQuery caps how many batched requests are issued to fetch metrics for all requested resources.
func MaxRequestsPerQuery(maxRequests int) Option {
	return func(builder *Builder) error {
		builder.MaxRequestsPerQuery = &maxRequests
		return nil
	}
}
