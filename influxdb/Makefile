# Copyright The Perses Authors
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
# http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

.PHONY: db-up db-clean verify

# InfluxDB 1.8, 3 Core and 2.x with sample data
db-up:
	docker compose -f test-data/docker-compose.yml up -d
	docker compose -f test-data/docker-compose.yml wait seed

db-clean:
	docker compose -f test-data/docker-compose.yml down -v

verify:
	npm run lint
	npm run type-check
	npm run test
	npm run build
