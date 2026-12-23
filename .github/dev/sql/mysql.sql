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

-- Seed data of the SQL plugin end-to-end tests, for MySQL and MariaDB. Every host has one row per minute from six hours
-- before to six hours after the start of the database, and constant values, so that the tests do not depend on when
-- they run. The containers run on UTC, which is how the plugin reads DATETIME values.
CREATE TABLE e2e_metrics (
    ts DATETIME NOT NULL,
    host VARCHAR(100) NOT NULL,
    cpu INT NOT NULL,
    memory DECIMAL(5,2) NOT NULL,
    ts_unix BIGINT NOT NULL,
    ts_unix_ms BIGINT NOT NULL
);

INSERT INTO e2e_metrics
WITH RECURSIVE minutes (n) AS (
    SELECT -360
    UNION ALL
    SELECT n + 1 FROM minutes WHERE n < 360
),
hosts (host, cpu) AS (
    SELECT 'web-1', 11
    UNION ALL
    SELECT 'web-2', 22
    UNION ALL
    SELECT 'db''1', 33
),
points (ts) AS (
    SELECT CAST(DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%d %H:%i:00') AS DATETIME) + INTERVAL n MINUTE FROM minutes
)
SELECT ts, host, cpu, cpu * 2, UNIX_TIMESTAMP(ts), UNIX_TIMESTAMP(ts) * 1000
FROM points
CROSS JOIN hosts;

-- Only reachable with a client certificate
CREATE USER 'perses_x509'@'%' IDENTIFIED BY 'perses_test_password' REQUIRE X509;
GRANT SELECT ON perses_test.* TO 'perses_x509'@'%';
