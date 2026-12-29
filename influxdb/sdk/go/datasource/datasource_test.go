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
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCreate(t *testing.T) {
	builder, err := create(Version(VersionV1), Database("db"), HTTPProxy("http://localhost:8086"))
	require.NoError(t, err)
	assert.Equal(t, "db", builder.Database)
	assert.Equal(t, "http://localhost:8086", builder.Proxy.Spec.URL.String())

	_, err = create(Version(VersionV3), Bucket("b"), DirectURL("http://localhost:8181"))
	assert.NoError(t, err)

	for name, options := range map[string][]Option{
		"no url":      {Version(VersionV1), Database("db")},
		"two urls":    {Version(VersionV1), Database("db"), DirectURL("http://a"), HTTPProxy("http://b")},
		"no version":  {DirectURL("http://a")},
		"no database": {Version(VersionV1), DirectURL("http://a")},
		"no bucket":   {Version(VersionV3), DirectURL("http://a")},
		// The schema rejects the settings of the other version
		"bucket with v1":   {Version(VersionV1), Database("db"), Bucket("b"), DirectURL("http://a")},
		"org with v1":      {Version(VersionV1), Database("db"), Organization("o"), DirectURL("http://a")},
		"database with v3": {Version(VersionV3), Bucket("b"), Database("db"), DirectURL("http://a")},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := create(options...)
			assert.Error(t, err)
		})
	}
}

func TestUnmarshalValidates(t *testing.T) {
	var spec PluginSpec
	require.NoError(t, json.Unmarshal([]byte(`{"version":"v3","bucket":"b","directUrl":"http://a"}`), &spec))
	assert.Error(t, json.Unmarshal([]byte(`{"version":"v3","directUrl":"http://a"}`), &spec))
}
