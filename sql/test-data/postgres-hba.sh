#!/bin/bash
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

# The user perses_x509 has to present a client certificate. The first matching line wins.
set -euo pipefail
sed -i '1i hostssl all perses_x509 all scram-sha-256 clientcert=verify-ca\nhost all perses_x509 all reject' \
  "$PGDATA/pg_hba.conf"
