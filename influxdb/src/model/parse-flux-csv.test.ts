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

import { parseCsv, parseFluxCsv } from './parse-flux-csv';

describe('parseFluxCsv', () => {
  it('parses quoted cells and CRLF', () => {
    expect(parseCsv('a,"b,""c"""\r\n\r\nd')).toEqual([['a', 'b,"c"'], [''], ['d']]);
  });

  it('keeps one series per tag set across header blocks', () => {
    const csv = [
      ',result,table,_start,_stop,_time,_value,_field,_measurement,host',
      ',_result,0,x,x,2024-01-23T10:00:00Z,1,value,cpu,a',
      ',_result,1,x,x,2024-01-23T10:00:00Z,2,value,cpu,"b,c"',
      '',
      ',result,table,_start,_stop,_time,_value,_field,_measurement,region',
      ',_result,2,x,x,2024-01-23T10:00:00Z,true,up,svc,eu',
      '',
      '',
    ].join('\r\n');
    expect(parseFluxCsv(csv).map((s) => [s.metric, s.labels, s.values[0]?.[1]])).toEqual([
      ['cpu.value', { host: 'a' }, 1],
      ['cpu.value', { host: 'b,c' }, 2],
      ['svc.up', { region: 'eu' }, 1],
    ]);
  });

  it('throws error tables and results without _value', () => {
    expect(() => parseFluxCsv('error,reference\nboom,1\n')).toThrow('boom');
    expect(() => parseFluxCsv(',result,table,_time,used\n,_result,0,2024-01-23T10:00:00Z,1\n')).toThrow('_value');
  });

  it('only reads a table of the columns error and reference as an error', () => {
    expect(() => parseFluxCsv('#datatype,string,string\n,error,reference\n,boom,1\n')).toThrow('boom');
    // A tag named error is data
    const csv = ',result,table,_time,_value,error\n,_result,0,2024-01-23T10:00:00Z,1,timeout\n';
    expect(parseFluxCsv(csv).map((s) => [s.labels, s.values[0]?.[1]])).toEqual([[{ error: 'timeout' }, 1]]);
  });

  it('reads CSV without quotes the same way, and tells label sets apart which only differ in their columns', () => {
    expect(parseCsv('a,b\r\n\r\n,c\n')).toEqual([['a', 'b'], [''], ['', 'c']]);
    const csv = [
      ',result,table,_time,_value,_field,_measurement,host,region',
      ',_result,0,2024-01-23T10:00:00Z,1,v,m,a,',
      ',_result,1,2024-01-23T10:00:00Z,2,v,m,,a',
      ',_result,0,2024-01-23T10:00:10Z,3,v,m,a,',
    ].join('\n');
    expect(parseFluxCsv(csv).map((s) => [s.labels, s.values.map(([, value]) => value)])).toEqual([
      [{ host: 'a' }, [1, 3]],
      [{ region: 'a' }, [2]],
    ]);
  });
});
