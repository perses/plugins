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

export const queryExample = `-- The result needs a time column (TIMESTAMP type) and at least one numeric value column.
-- {start} and {end} are replaced with the dashboard time range in UTC.
SELECT time, device, temperature, humidity
FROM sensor
WHERE time >= {start} AND time <= {end}
ORDER BY time ASC

-- Number-typed and boolean columns are values; every other column is a label.
-- Set "database" below, or qualify the table names in the SQL.`;
