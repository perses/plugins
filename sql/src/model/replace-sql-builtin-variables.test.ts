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
import type { AbsoluteTimeRange } from '@perses-dev/spec';

import { replaceSQLBuiltinVariables } from './replace-sql-builtin-variables';
describe('replaceSQLBuiltinVariables', () => {
  const timeRange: AbsoluteTimeRange = {
    start: new Date('2024-01-23T10:00:00.000Z'),
    end: new Date('2024-01-23T11:00:00.000Z'),
  };
  const intervalMs = 60000; // 60 seconds
  describe('ISO8601 format', () => {
    it('should replace $__timeFrom with ISO timestamp', () => {
      const query = 'SELECT * FROM metrics WHERE timestamp >= $__timeFrom';
      const result = replaceSQLBuiltinVariables(query, timeRange, intervalMs);
      expect(result).toBe("SELECT * FROM metrics WHERE timestamp >= '2024-01-23T10:00:00.000Z'");
    });
    it('should replace ${__timeFrom} with ISO timestamp', () => {
      const query = 'SELECT * FROM metrics WHERE timestamp >= ${__timeFrom}';
      const result = replaceSQLBuiltinVariables(query, timeRange, intervalMs);
      expect(result).toBe("SELECT * FROM metrics WHERE timestamp >= '2024-01-23T10:00:00.000Z'");
    });
  });
  describe('$__timeFilter macro', () => {
    it('should replace $__timeFilter(column) with BETWEEN clause', () => {
      const query = 'SELECT * FROM metrics WHERE $__timeFilter(timestamp)';
      const result = replaceSQLBuiltinVariables(query, timeRange, intervalMs);
      expect(result).toBe(
        "SELECT * FROM metrics WHERE timestamp BETWEEN '2024-01-23T10:00:00.000Z' AND '2024-01-23T11:00:00.000Z'",
      );
    });
  });

  describe('$__timeFilter column names', () => {
    const range = "BETWEEN '2024-01-23T10:00:00.000Z' AND '2024-01-23T11:00:00.000Z'";

    it.each([
      't.time',
      'metrics.public.created_at',
      '"Time"',
      't."Created At"',
      '`timestamp`',
      '`my db`.`my table`.ts',
    ])('accepts %s', (column) => {
      const result = replaceSQLBuiltinVariables(`WHERE $__timeFilter(${column})`, timeRange, intervalMs);

      expect(result).toBe(`WHERE ${column} ${range}`);
    });

    it('ignores the spaces around the column', () => {
      const result = replaceSQLBuiltinVariables('WHERE $__timeFilter( t.time )', timeRange, intervalMs);

      expect(result).toBe(`WHERE t.time ${range}`);
    });

    it('replaces every filter of a query on its own', () => {
      const result = replaceSQLBuiltinVariables('$__timeFilter(a.t) OR $__timeFilter(b.t)', timeRange, intervalMs);

      expect(result).toBe(`a.t ${range} OR b.t ${range}`);
    });
  });

  describe('$__timeFilter expressions', () => {
    const range = "BETWEEN '2024-01-23T10:00:00.000Z' AND '2024-01-23T11:00:00.000Z'";

    it.each([
      'COALESCE(updated_at, created_at)',
      "date_trunc('hour', t.time)",
      "CONVERT_TZ(ts, '+00:00', @@session.time_zone)",
      "(payload->>'at')::timestamptz",
      "to_timestamp(replace(\"a)b\", ')', ''), 'YYYY')",
    ])('accepts %s', (expression) => {
      const result = replaceSQLBuiltinVariables(
        `WHERE $__timeFilter(${expression}) AND (x = 1)`,
        timeRange,
        intervalMs,
      );

      expect(result).toBe(`WHERE ${expression} ${range} AND (x = 1)`);
    });

    it.each(['$__timeFilter()', '$__timeFilter(COALESCE(a, b)', "$__timeFilter('a)", '$__timeFilter time'])(
      'leaves %s for the database to report',
      (filter) => {
        expect(replaceSQLBuiltinVariables(`WHERE ${filter}`, timeRange, intervalMs)).toBe(`WHERE ${filter}`);
      },
    );
  });
});
