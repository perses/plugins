#!/usr/bin/env bash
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

# Write CPU samples into the test instances of docker-compose.test.yaml: one every 10s for three hosts, from two hours ago to
# one hour ahead, so that a dashboard of the last hour stays filled for a while. Each host has constant values.
set -euo pipefail

lines=$(mktemp)
trap 'rm -f "$lines"' EXIT
now=$(($(date +%s) / 60 * 60))
for ((t = now - 7200; t <= now + 3600; t += 10)); do
  echo "cpu,host=server01,region=eu value=11,load=1 $t"
  echo "cpu,host=server02,region=eu value=22,load=2 $t"
  echo "cpu,host=server03,region=us value=33,load=3 $t"
done >"$lines"

# The servers may still be starting, and the token of InfluxDB 2 only exists once its setup has finished
write() {
  curl -fsS -o /dev/null --retry 60 --retry-delay 2 --retry-all-errors --data-binary "@$lines" "$@"
}
write "${V1_URL:-http://localhost:8086}/write?db=testdb&precision=s"
write "${V3_URL:-http://localhost:8181}/api/v3/write_lp?db=testdb&precision=second"
write "${V2_URL:-http://localhost:8087}/api/v2/write?org=testorg&bucket=testbucket&precision=s" \
  -H 'Authorization: Token test-token-12345'
# The TLS servers, where their addresses are given (docker-compose.test.yaml does)
if [[ -n "${CA_FILE:-}" ]]; then
  write "$V1_TLS_URL/write?db=testdb&precision=s" --cacert "$CA_FILE"
  write "$V3_TLS_URL/api/v3/write_lp?db=testdb&precision=second" --cacert "$CA_FILE"
  write "$V2_TLS_URL/api/v2/write?org=testorg&bucket=testbucket&precision=s" --cacert "$CA_FILE" \
    -H 'Authorization: Token test-token-12345'
fi
echo 'Test data written.'
