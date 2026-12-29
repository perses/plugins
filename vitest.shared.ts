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

import { resolve } from 'node:path';

import { defineConfig, mergeConfig } from 'vitest/config';

type VitestPackageOptions = {
  packageDir: string;
  setupFiles?: string[];
  passWithNoTests?: boolean;
};

const repoRoot = import.meta.dirname;

// Common Vitest configuration shared across packages
const sharedConfig = defineConfig({
  resolve: {
    alias: [
      {
        find: /^@perses-dev\/(client|components|dashboards|explore|plugin-system|spec)$/,
        replacement: resolve(repoRoot, 'node_modules/@perses-dev/$1/dist/index.js'),
      },
      {
        // Load the CommonJS entry natively instead of transforming the thousands of ES module icon files.
        find: /^mdi-material-ui$/,
        replacement: resolve(repoRoot, 'node_modules/mdi-material-ui/index.js'),
      },
    ],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{ts,tsx,js,jsx}', 'src/**/*.spec.{ts,tsx,js,jsx}'],
    server: {
      deps: {
        inline: [/@perses-dev\/(components|dashboards|plugin-system)/],
      },
    },
    setupFiles: [resolve(repoRoot, 'vitest.setup.ts')],
    testTimeout: 15_000,
  },
});

export function definePackageVitestConfig({
  packageDir,
  setupFiles = [],
  passWithNoTests = false,
}: VitestPackageOptions): ReturnType<typeof mergeConfig> {
  return mergeConfig(
    sharedConfig,
    defineConfig({
      test: {
        root: packageDir,
        passWithNoTests,
        setupFiles: setupFiles.map((file) => resolve(packageDir, file)),
      },
    }),
  );
}
