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

package main

import (
	"os"
	"os/exec"
	"path/filepath"

	"github.com/perses/plugins/scripts/npm"
	"github.com/sirupsen/logrus"
)

// Each plugin is its own Go module, so running `go test ./...` at the root of the repository doesn't cover them.
func main() {
	var failedPlugins []string

	for _, workspace := range npm.MustGetWorkspaces(".") {
		if _, err := os.Stat(filepath.Join(workspace, "go.mod")); os.IsNotExist(err) {
			logrus.Infof("skipping go tests for %s (no go.mod)", workspace)
			continue
		}

		cmd := exec.Command("go", "test", "-count=1", "./...")
		cmd.Dir = workspace
		cmd.Stdout = os.Stdout
		cmd.Stderr = os.Stderr
		if execErr := cmd.Run(); execErr != nil {
			failedPlugins = append(failedPlugins, workspace)
			logrus.WithError(execErr).Errorf("go tests failed for the plugin %s", workspace)
		} else {
			logrus.Infof("go tests passed for the plugin %s", workspace)
		}
	}
	if len(failedPlugins) > 0 {
		logrus.Fatalf("some plugins failed the go tests: %v", failedPlugins)
	} else {
		logrus.Info("all plugins passed the go tests")
	}
}
