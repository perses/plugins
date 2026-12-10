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

// This module only depends on the lines of the logs: it works for the logs of any datasource.

/** The part of a pattern that differs from one log to the next. */
export const WILDCARD = '<*>';

export interface LogPattern {
  /** The words of the lines of the pattern, the ones that differ replaced by `<*>`. */
  pattern: string;
  /** Number of lines of the pattern. */
  count: number;
  /** A line of the pattern. */
  example: string;
}

export interface FindPatternsOptions {
  /** Share of the words two lines must have in common to be of the same pattern. Defaults to 0.5. */
  similarity?: number;
  /** Maximum number of patterns. Defaults to 50. */
  maxPatterns?: number;
}

interface Cluster {
  tokens: string[];
  count: number;
  example: string;
}

// Values that differ from one log to the next whatever their message: they are wildcards from the start, so that
// lines are grouped by what they say rather than by the IDs and the numbers they carry.
const VARIABLE_VALUES = [
  // Dates and times, e.g. 2026-12-08T20:38:19.097Z, before their numbers are.
  /\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?/g,
  /\b\d{2}:\d{2}:\d{2}(?:[.,]\d+)?\b/g,
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
  /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g,
  /\b(?=[0-9a-f]*\d)[0-9a-f]{12,}\b/gi,
  /(?<![\w.])-?\d+(?:\.\d+)?(?:[a-zµ%]{1,3})?(?![\w.])/gi,
];
const MAX_TOKENS = 100;

function tokenize(line: string): string[] {
  let masked = line;
  for (const pattern of VARIABLE_VALUES) masked = masked.replace(pattern, WILDCARD);
  return masked
    .split(/\s+/)
    .filter((token) => token !== '')
    .slice(0, MAX_TOKENS);
}

// Share of the words of two lines of the same length that are the same, a wildcard matching anything.
function similarity(pattern: string[], tokens: string[]): number {
  let same = 0;
  for (let index = 0; index < tokens.length; index++) {
    if (pattern[index] === tokens[index] || pattern[index] === WILDCARD) same++;
  }
  return same / tokens.length;
}

/**
 * findPatterns groups log lines by pattern, as the Drain algorithm does: lines with the same number of words, most of
 * them in common, are of the same pattern, and the words where they differ are wildcards. The most frequent patterns
 * come first.
 */
export function findPatterns(lines: string[], options: FindPatternsOptions = {}): LogPattern[] {
  const { similarity: threshold = 0.5, maxPatterns = 50 } = options;
  // Lines are only compared with the patterns of their length and first word, as in the tree of Drain.
  const groups = new Map<string, Cluster[]>();
  for (const line of lines) {
    const tokens = tokenize(line);
    if (tokens.length === 0) continue;
    const first = tokens[0] === WILDCARD ? WILDCARD : (tokens[0] ?? '');
    const key = `${tokens.length} ${first}`;
    const clusters = groups.get(key) ?? [];
    groups.set(key, clusters);

    let best: Cluster | undefined;
    let bestSimilarity = -1;
    for (const cluster of clusters) {
      const score = similarity(cluster.tokens, tokens);
      if (score > bestSimilarity) {
        best = cluster;
        bestSimilarity = score;
      }
    }
    if (best && bestSimilarity >= threshold) {
      best.tokens = best.tokens.map((token, index) => (token === tokens[index] ? token : WILDCARD));
      best.count++;
    } else {
      clusters.push({ tokens, count: 1, example: line });
    }
  }
  return [...groups.values()]
    .flat()
    .map(({ tokens, count, example }) => ({ pattern: tokens.join(' '), count, example }))
    .toSorted((a, b) => b.count - a.count || a.pattern.localeCompare(b.pattern))
    .slice(0, maxPatterns);
}

// A dollar is written `[$]`: query languages read `$name` as a variable, even in a regular expression.
function escapeRegex(text: string): string {
  return text.replace(/[.*+?^{}()|[\]\\]/g, String.raw`\$&`).replaceAll('$', '[$]');
}

/**
 * patternRegex returns a regular expression matching the lines of a pattern, in the RE2 syntax that ClickHouse,
 * Loki and most log stores support.
 */
export function patternRegex(pattern: string): string {
  const words = pattern.split(' ').map((word) => word.split(WILDCARD).map(escapeRegex).join('.*?'));
  return `^\\s*${words.join(String.raw`\s+`)}\\s*$`;
}
