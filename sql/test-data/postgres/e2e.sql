-- Copyright The Perses Authors
-- Licensed under the Apache License, Version 2.0 (the "License");
-- you may not use this file except in compliance with the License.
-- You may obtain a copy of the License at
--
-- http://www.apache.org/licenses/LICENSE-2.0
--
-- Unless required by applicable law or agreed to in writing, software
-- distributed under the License is distributed on an "AS IS" BASIS,
-- WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
-- See the License for the specific language governing permissions and
-- limitations under the License.

-- Seed data of the SQL plugin end-to-end tests. Every host has one row per minute from six hours before to six hours
-- after the start of the database, and constant values, so that the tests do not depend on when they run.
CREATE TABLE e2e_metrics (
    ts TIMESTAMPTZ NOT NULL,
    host VARCHAR(100) NOT NULL,
    cpu INT NOT NULL,
    memory DECIMAL(5,2) NOT NULL,
    ts_unix BIGINT NOT NULL,
    ts_unix_ms BIGINT NOT NULL
);

INSERT INTO e2e_metrics
SELECT
    t,
    h.host,
    h.cpu,
    h.cpu * 2,
    EXTRACT(EPOCH FROM t)::BIGINT,
    EXTRACT(EPOCH FROM t)::BIGINT * 1000
FROM generate_series(
    date_trunc('minute', now()) - INTERVAL '6 hours',
    date_trunc('minute', now()) + INTERVAL '6 hours',
    INTERVAL '1 minute'
) AS t
CROSS JOIN (VALUES ('web-1', 11), ('web-2', 22), ('db''1', 33)) AS h(host, cpu);

-- Only reachable with a client certificate, see postgres-hba.sh
CREATE ROLE perses_x509 LOGIN PASSWORD 'perses_test_password';
GRANT SELECT ON e2e_metrics TO perses_x509;
