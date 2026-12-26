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

# Creates the certificates of the SQL plugin test databases. They only exist in the volume of the test containers.
set -euo pipefail
cd /certs

# This runs again with every `docker compose up`: keep certificates which the running databases may have loaded
if [[ -f mysql.key ]] && openssl x509 -checkend 86400 -noout -in ca.crt >/dev/null; then
  exit 0
fi

authority() {
  openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=$2" -keyout "$1.key" -out "$1.crt" 2>/dev/null
}

# $1: file name, $2: common name, $3: extension
certificate() {
  openssl req -newkey rsa:2048 -nodes -subj "/CN=$2" -keyout "$1.key" -out "$1.csr" 2>/dev/null
  openssl x509 -req -in "$1.csr" -CA ca.crt -CAkey ca.key -CAcreateserial -days 30 -out "$1.crt" \
    -extfile <(echo "$3") 2>/dev/null
}

authority ca e2e-ca
# Nothing is signed by this one, for the tests which have to fail
authority other-ca e2e-other-ca
certificate server localhost 'subjectAltName=DNS:localhost,IP:127.0.0.1'
certificate client perses_x509 'extendedKeyUsage=clientAuth'

# The databases refuse a key which others can read: 70 is postgres, 999 is mysql
install -o 70 -g 70 -m 600 server.key postgres.key
install -o 999 -g 999 -m 600 server.key mysql.key
# Perses reads the client key as an unprivileged user
chmod 644 ./*.crt client.key
