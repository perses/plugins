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

package metricsbatchquery

import (
	"strings"
	"testing"
)

const (
	validSubscription = "00000000-0000-0000-0000-000000000000"
	validResourceID   = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/my-rg/providers/Microsoft.Compute/virtualMachines/virtual-machine-name-1"
)

func createValid(options ...Option) (Builder, error) {
	// Default spec for ease
	return create(validSubscription, []string{validResourceID}, "Microsoft.Compute/virtualMachines", []string{"Percentage CPU"}, options...)
}

func TestMetricsBatchQueryBuilder(t *testing.T) {
	builder, err := createValid(
		Aggregations(AggregationAverage, AggregationMaximum),
		Interval("PT5M"),
		Top(10),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if builder.SubscriptionID != validSubscription {
		t.Errorf("subscriptionId mismatch: %s", builder.SubscriptionID)
	}
	if len(builder.ResourceIDs) != 1 || builder.ResourceIDs[0] != validResourceID {
		t.Errorf("resourceIds mismatch: %v", builder.ResourceIDs)
	}
	if builder.MetricNamespace != "Microsoft.Compute/virtualMachines" {
		t.Errorf("metricNamespace mismatch: %s", builder.MetricNamespace)
	}
	if len(builder.MetricNames) != 1 || builder.MetricNames[0] != "Percentage CPU" {
		t.Errorf("metricNames mismatch: %v", builder.MetricNames)
	}
	if len(builder.Aggregations) != 2 {
		t.Errorf("aggregations mismatch: %v", builder.Aggregations)
	}
	if builder.Interval != "PT5M" {
		t.Errorf("interval mismatch: %s", builder.Interval)
	}
	if builder.Top == nil || *builder.Top != 10 {
		t.Errorf("top mismatch: %v", builder.Top)
	}
}

func TestAcceptsVariables(t *testing.T) {
	_, err := create("$subscription", []string{"$resource", "${resource2}"}, "Microsoft.Compute/virtualMachines", []string{"Percentage CPU"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestRejectsInvalidSubscriptionID(t *testing.T) {
	_, err := create("not-a-uuid", []string{validResourceID}, "ns", []string{"metric"})
	if err == nil {
		t.Fatal("expected an error when subscriptionId is not a UUID or a variable")
	}
	if !strings.Contains(err.Error(), "subscriptionId") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRequiresResourceIDs(t *testing.T) {
	_, err := create(validSubscription, nil, "ns", []string{"metric"})
	if err == nil {
		t.Fatal("expected an error when resourceIds is empty")
	}
	if !strings.Contains(err.Error(), "resourceIds must contain at least one") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRejectsInvalidResourceID(t *testing.T) {
	_, err := create(validSubscription, []string{"virtualMachines/vm"}, "ns", []string{"metric"})
	if err == nil {
		t.Fatal("expected an error when a resourceId does not start with '/'")
	}
	if !strings.Contains(err.Error(), "resourceId") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRequiresMetricNamespace(t *testing.T) {
	_, err := create(validSubscription, []string{validResourceID}, "", []string{"metric"})
	if err == nil {
		t.Fatal("expected an error when metricNamespace is empty")
	}
	if !strings.Contains(err.Error(), "metricNamespace cannot be empty") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRequiresMetricNames(t *testing.T) {
	_, err := create(validSubscription, []string{validResourceID}, "ns", nil)
	if err == nil {
		t.Fatal("expected an error when metricNames is empty")
	}
	if !strings.Contains(err.Error(), "metricNames must contain at least one") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRejectsUnsupportedAggregation(t *testing.T) {
	_, err := createValid(Aggregations("median"))
	if err == nil {
		t.Fatal("expected an error when an aggregation is not supported")
	}
	if !strings.Contains(err.Error(), "unsupported aggregation") {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestRejectsInvalidInterval(t *testing.T) {
	for _, interval := range []string{"1m", "P", "PT"} {
		t.Run(interval, func(t *testing.T) {
			if _, err := createValid(Interval(interval)); err == nil {
				t.Errorf("expected an error for interval %q", interval)
			}
		})
	}
}

func TestRejectsNonPositiveTop(t *testing.T) {
	_, err := createValid(Top(0))
	if err == nil {
		t.Fatal("expected an error when top is 0")
	}
	if !strings.Contains(err.Error(), "top must be greater than 0") {
		t.Errorf("unexpected error: %v", err)
	}
}
