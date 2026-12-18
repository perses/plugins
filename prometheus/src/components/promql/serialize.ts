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

// Forked from https://github.com/prometheus/prometheus/blob/65f610353919b1c7b42d3776c3a95b68046a6bba/web/ui/mantine-ui/src/promql/serialize.ts

import { convertTimeToDuration, formatDuration } from '@perses-dev/spec';

import type { VectorSelector, StartOrEnd, MatrixSelector } from './ast';
import type ASTNode from './ast';
import { matchType, vectorMatchCardinality, nodeType } from './ast';
import {
  aggregatorsWithParam,
  maybeParenthesizeBinopChild,
  escapeString,
  maybeQuoteLabelName,
  metricContainsExtendedCharset,
} from './utils';

const labelNameList = (labels: string[], separator = ', '): string => {
  return labels.map((ln) => maybeQuoteLabelName(ln)).join(separator);
};

const serializeAtAndOffset = (timestamp: number | null, startOrEnd: StartOrEnd, offset: number): string => {
  let at = '';
  if (timestamp !== null) {
    at = ` @ ${(timestamp / 1000).toFixed(3)}`;
  } else if (startOrEnd !== null) {
    at = ` @ ${startOrEnd}()`;
  }

  let formattedOffset = '';
  if (offset > 0) {
    formattedOffset = ` offset ${formatDuration(convertTimeToDuration(offset))}`;
  } else if (offset < 0) {
    formattedOffset = ` offset -${formatDuration(convertTimeToDuration(-offset))}`;
  }

  return `${at}${formattedOffset}`;
};

const serializeSelector = (node: VectorSelector | MatrixSelector): string => {
  const matchers = node.matchers
    .filter((m) => !(m.name === '__name__' && m.type === matchType.equal && m.value === node.name))
    .map((m) => `${maybeQuoteLabelName(m.name)}${m.type}"${escapeString(m.value)}"`);

  // A metric name outside the classic charset can only be written as a quoted
  // string, which goes first inside the braces: {"my.metric", job="x"}.
  const metricExtendedCharset = metricContainsExtendedCharset(node.name);
  if (metricExtendedCharset) {
    matchers.unshift(`"${escapeString(node.name)}"`);
  }

  const range = node.type === nodeType.matrixSelector ? `[${formatDuration(convertTimeToDuration(node.range))}]` : '';
  const atAndOffset = serializeAtAndOffset(node.timestamp, node.startOrEnd, node.offset);

  return `${metricExtendedCharset ? '' : node.name}${matchers.length > 0 ? `{${matchers.join(',')}}` : ''}${range}${atAndOffset}`;
};

const serializeNode = (node: ASTNode, indent = 0, pretty = false, initialIndent = true): string => {
  const childListSeparator = pretty ? '\n' : '';
  const childSeparator = pretty ? '\n' : ' ';
  const childIndent = indent + 2;
  const ind = pretty ? ' '.repeat(indent) : '';
  // Needed for unary operators.
  const initialInd = initialIndent ? ind : '';

  switch (node.type) {
    case nodeType.aggregation: {
      let grouping = '';
      if (node.without) {
        grouping = ` without(${labelNameList(node.grouping)}) `;
      } else if (node.grouping.length > 0) {
        grouping = ` by(${labelNameList(node.grouping)}) `;
      }

      return `${initialInd}${node.op}${grouping}(${childListSeparator}${
        aggregatorsWithParam.includes(node.op) && node.param !== null
          ? `${serializeNode(node.param, childIndent, pretty)},${childSeparator}`
          : ''
      }${serializeNode(node.expr, childIndent, pretty)}${childListSeparator}${ind})`;
    }

    case nodeType.subquery:
      return `${initialInd}${serializeNode(node.expr, indent, pretty)}[${formatDuration(convertTimeToDuration(node.range))}:${
        node.step !== 0 ? formatDuration(convertTimeToDuration(node.step)) : ''
      }]${serializeAtAndOffset(node.timestamp, node.startOrEnd, node.offset)}`;

    case nodeType.parenExpr:
      return `${initialInd}(${childListSeparator}${serializeNode(
        node.expr,
        childIndent,
        pretty,
      )}${childListSeparator}${ind})`;

    case nodeType.call: {
      const sep = node.args.length > 0 ? childListSeparator : '';

      return `${initialInd}${node.func.name}(${sep}${node.args
        .map((arg) => serializeNode(arg, childIndent, pretty))
        .join(',' + childSeparator)}${sep}${node.args.length > 0 ? ind : ''})`;
    }

    case nodeType.matrixSelector:
      return `${initialInd}${serializeSelector(node)}`;

    case nodeType.vectorSelector:
      return `${initialInd}${serializeSelector(node)}`;

    case nodeType.numberLiteral:
      return `${initialInd}${node.val}`;

    case nodeType.stringLiteral:
      return `${initialInd}"${escapeString(node.val)}"`;

    case nodeType.unaryExpr:
      return `${initialInd}${node.op}${serializeNode(node.expr, indent, pretty, false)}`;

    case nodeType.binaryExpr: {
      let matching = '';
      let grouping = '';
      const vm = node.matching;
      const groupModifier =
        vm !== null && (vm.card === vectorMatchCardinality.manyToOne || vm.card === vectorMatchCardinality.oneToMany);
      // group_left / group_right must follow on() or ignoring(), even when the label list is empty.
      if (vm !== null && (vm.labels.length > 0 || vm.on || groupModifier)) {
        if (vm.on) {
          matching = ` on(${labelNameList(vm.labels)})`;
        } else {
          matching = ` ignoring(${labelNameList(vm.labels)})`;
        }

        if (groupModifier) {
          grouping = ` group_${vm.card === vectorMatchCardinality.manyToOne ? 'left' : 'right'}(${labelNameList(vm.include, ',')})`;
        }
      }

      return `${serializeNode(maybeParenthesizeBinopChild(node.op, node.lhs), childIndent, pretty)}${childSeparator}${ind}${
        node.op
      }${node.bool ? ' bool' : ''}${matching}${grouping}${childSeparator}${serializeNode(
        maybeParenthesizeBinopChild(node.op, node.rhs),
        childIndent,
        pretty,
      )}`;
    }

    case nodeType.placeholder:
      // TODO: Should we just throw an error when trying to serialize an AST containing a placeholder node?
      // (that would currently break editing-as-text of ASTs that contain placeholders)
      return `${initialInd}…${
        node.children.length > 0
          ? `(${childListSeparator}${node.children
              .map((child) => serializeNode(child, childIndent, pretty))
              .join(',' + childSeparator)}${childListSeparator}${ind})`
          : ''
      }`;

    default:
      throw new Error('unsupported node type');
  }
};

export default serializeNode;
