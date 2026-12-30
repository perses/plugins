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
	"strings"
	"testing"
)

func TestRegionalMetricsDatasourceBuilder(t *testing.T) {
	builder, err := create(
		DirectURL("https://eastus.metrics.monitor.azure.com"),
		MaxRequestsPerQuery(5),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if builder.DirectURL != "https://eastus.metrics.monitor.azure.com" {
		t.Errorf("directUrl mismatch: %s", builder.DirectURL)
	}
	if builder.MaxRequestsPerQuery == nil || *builder.MaxRequestsPerQuery != 5 {
		t.Errorf("maxRequestsPerQuery mismatch: %v", builder.MaxRequestsPerQuery)
	}
}

func TestRequiresDirectURLOrProxy(t *testing.T) {
	_, err := create()
	if err == nil {
		t.Fatal("expected an error when neither directUrl nor proxy is set")
	}
	if !strings.Contains(err.Error(), "directUrl or proxy cannot be empty") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRejectsDirectURLAndProxy(t *testing.T) {
	_, err := create(
		DirectURL("https://eastus.metrics.monitor.azure.com"),
		HTTPProxy("https://eastus.metrics.monitor.azure.com"),
	)
	if err == nil {
		t.Fatal("expected an error when both directUrl and proxy are set")
	}
	if !strings.Contains(err.Error(), "at most directUrl or proxy") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRejectsNonPositiveMaxRequestsPerQuery(t *testing.T) {
	_, err := create(
		DirectURL("https://eastus.metrics.monitor.azure.com"),
		MaxRequestsPerQuery(0),
	)
	if err == nil {
		t.Fatal("expected an error when maxRequestsPerQuery is 0")
	}
	if !strings.Contains(err.Error(), "maxRequestsPerQuery must be greater than 0") {
		t.Errorf("unexpected error: %v", err)
	}
}
