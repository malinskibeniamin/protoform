import { readFileSync } from 'node:fs';
import ts from 'typescript';

import { authoredFiles } from './source-files';
import { detachedTestOwner } from './test-policy-owners';

const testPath = /\.(?:test|test-utils|fixture|setup)\.[cm]?[jt]sx?$/u;
const rstestModule = /^@rstest\/(?:core|playwright)(?:\/|$)/u;
const testingLibraryModule = /^@testing-library\/(?:react|dom)$/u;
const mswModule = /^msw\/(?:node|browser)$/u;
const fixtureModule = /(?:^|\/)e2e\.test-utils(?:\.[jt]s)?$/u;
const caseNames = new Set(['test', 'it', 'describe']);
const hiddenCases = new Set(['skip', 'skipIf', 'if', 'runIf', 'only', 'todo', 'fails', 'failing']);
const spyCapable = new Set(['mock', 'doMock', 'mockRequire', 'doMockRequire', 'mockObject']);
const recorderExpectation = /^expect\([\w.]+\)/u;
const rstestReplacements = new Set(['stubGlobal', 'importMock', 'requireMock']);

interface RunnerBindings {
  exports: string[];
  names: Map<string, string>;
  namespaces: Set<string>;
}

function bindingsFor(...exports: string[]) {
  return { exports, names: new Map<string, string>(), namespaces: new Set<string>() };
}

function registerBindings(importClause: ts.ImportClause | undefined, runner: RunnerBindings) {
  const bindings = importClause?.namedBindings;
  if (!bindings || importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) {
    return;
  }
  if (ts.isNamespaceImport(bindings)) {
    runner.namespaces.add(bindings.name.text);
    return;
  }
  registerNames(bindings, runner);
}

function registerNames(bindings: ts.NamedImports | ts.ObjectBindingPattern, runner: RunnerBindings) {
  const { elements } = bindings;
  for (const element of elements) {
    if ((ts.isImportSpecifier(element) && element.isTypeOnly) || !ts.isIdentifier(element.name)) {
      continue;
    }
    const imported = element.propertyName ?? element.name;
    if ((ts.isIdentifier(imported) || ts.isStringLiteral(imported)) && runner.exports.includes(imported.text)) {
      runner.names.set(element.name.text, imported.text);
    }
  }
}

function readBindings(source: ts.SourceFile) {
  const rstest = bindingsFor('rstest', 'rs');
  rstest.names.set('rstest', 'rstest');
  rstest.names.set('rs', 'rs');
  const bun = bindingsFor('mock');
  const tests = bindingsFor(...caseNames, 'beforeEach', 'afterEach', 'beforeAll', 'afterAll', 'expect');
  tests.names.set('expect', 'expect');
  const fixtures = bindingsFor('withLocale');
  const testingLibrary = bindingsFor('waitFor');
  const msw = bindingsFor('setupWorker', 'setupServer');
  const { statements } = source;
  for (const statement of statements) {
    if (!(ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier))) {
      continue;
    }
    const module = statement.moduleSpecifier.text;
    if (rstestModule.test(module)) {
      registerBindings(statement.importClause, rstest);
      registerBindings(statement.importClause, tests);
    } else if (module === 'bun:test') {
      registerBindings(statement.importClause, bun);
      registerBindings(statement.importClause, tests);
    } else if (fixtureModule.test(module)) {
      registerBindings(statement.importClause, fixtures);
      registerBindings(statement.importClause, tests);
    } else if (testingLibraryModule.test(module)) {
      registerBindings(statement.importClause, testingLibrary);
    } else if (mswModule.test(module)) {
      registerBindings(statement.importClause, msw);
    }
  }
  return { rstest, bun, tests, fixtures, testingLibrary, msw, servers: new Set<string>() };
}

function member(node: ts.Expression) {
  if (ts.isPropertyAccessExpression(node)) {
    return { owner: node.expression, name: node.name.text };
  }
  return ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression)
    ? { owner: node.expression, name: node.argumentExpression.text }
    : undefined;
}

function binding(node: ts.Expression, runner: RunnerBindings) {
  if (ts.isIdentifier(node)) {
    return runner.names.get(node.text);
  }
  const path = member(node);
  return path !== undefined &&
    runner.exports.includes(path.name) &&
    ts.isIdentifier(path.owner) &&
    runner.namespaces.has(path.owner.text)
    ? path.name
    : undefined;
}

type Bindings = ReturnType<typeof readBindings>;

function isBunTestType(type: ts.TypeNode | undefined) {
  return (
    type !== undefined &&
    ts.isImportTypeNode(type) &&
    type.isTypeOf &&
    ts.isLiteralTypeNode(type.argument) &&
    ts.isStringLiteral(type.argument.literal) &&
    type.argument.literal.text === 'bun:test'
  );
}

function recordBinding(node: ts.VariableDeclaration, bindings: Bindings) {
  const { initializer, name } = node;
  if (ts.isObjectBindingPattern(name) && isBunTestType(node.type)) {
    registerNames(name, bindings.bun);
    registerNames(name, bindings.tests);
    return;
  }
  if (!(ts.isIdentifier(name) && initializer)) {
    return;
  }
  const method = binding(initializer, bindings.tests);
  if (method !== undefined) {
    bindings.tests.names.set(name.text, method);
  }
  if (!ts.isCallExpression(initializer)) {
    return;
  }
  const callee = member(initializer.expression);
  if (binding(initializer.expression, bindings.msw)) {
    bindings.servers.add(name.text);
  } else if (
    binding(initializer.expression, bindings.fixtures) ||
    (callee?.name === 'extend' && binding(callee.owner, bindings.tests) === 'test')
  ) {
    bindings.tests.names.set(name.text, 'test');
  }
}

function requiresStrictMsw(node: ts.Expression | undefined) {
  if (node === undefined || !ts.isObjectLiteralExpression(node)) {
    return true;
  }
  const option = node.properties.findLast(
    (property) =>
      ts.isSpreadAssignment(property) ||
      ts.isComputedPropertyName(property.name) ||
      property.name.text === 'onUnhandledRequest'
  );
  return (
    !(option && ts.isPropertyAssignment(option)) ||
    ts.isComputedPropertyName(option.name) ||
    !ts.isStringLiteralLike(option.initializer) ||
    option.initializer.text !== 'error'
  );
}

function missingMatcher(node: ts.CallExpression) {
  let current: ts.Node = node;
  while (
    ts.isPropertyAccessExpression(current.parent) ||
    ts.isElementAccessExpression(current.parent) ||
    ts.isParenthesizedExpression(current.parent) ||
    ts.isAwaitExpression(current.parent)
  ) {
    current = current.parent;
  }
  return (
    ts.isExpressionStatement(current.parent) ||
    ts.isArrowFunction(current.parent) ||
    ts.isReturnStatement(current.parent)
  );
}

function harnessViolation(node: ts.CallExpression, bindings: Bindings) {
  const callee = member(node.expression);
  const direct = binding(node.expression, bindings.tests);
  if (direct === 'expect' && missingMatcher(node)) {
    return 'call a matcher on expect(...); an assertion without a matcher cannot fail.';
  }
  const target = direct === undefined && callee ? callee.owner : node.expression;
  const method = binding(target, bindings.tests);
  if (method && callee?.name !== 'extend' && !(ts.isIdentifier(target) && target.text === method)) {
    return `call ${method} by its original name to keep it visible to Landmines.`;
  }
  if (callee && method && caseNames.has(method) && hiddenCases.has(callee.name)) {
    return `register an unconditional case instead of using ${method}.${callee.name}; assert expected errors directly.`;
  }
  return callee && (callee.name === 'listen' || callee.name === 'start')
    ? mswViolation(callee.owner, node.arguments[0], bindings)
    : undefined;
}

function mswViolation(owner: ts.Expression, options: ts.Expression | undefined, bindings: Bindings) {
  const msw = ts.isCallExpression(owner)
    ? binding(owner.expression, bindings.msw)
    : ts.isIdentifier(owner) && bindings.servers.has(owner.text);
  return msw && requiresStrictMsw(options)
    ? "start MSW with { onUnhandledRequest: 'error' }; declare intentional passthroughs as handlers."
    : undefined;
}

function isObservationOptions(node: ts.Expression | undefined) {
  if (node === undefined || !ts.isObjectLiteralExpression(node) || node.properties.length !== 1) {
    return false;
  }
  const [property] = node.properties;
  return (
    property !== undefined &&
    ts.isPropertyAssignment(property) &&
    (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
    property.name.text === 'spy' &&
    property.initializer.kind === ts.SyntaxKind.TrueKeyword
  );
}

function hasImplementation(node: ts.CallExpression) {
  const [implementation] = node.arguments;
  return (
    implementation !== undefined &&
    !(node.arguments.length === 1 && ts.isIdentifier(implementation) && implementation.text === 'undefined')
  );
}

function changesTestBudget(node: ts.Expression | undefined) {
  if (node === undefined || !ts.isObjectLiteralExpression(node)) {
    return false;
  }
  return node.properties.some((property) => {
    const { name } = property;
    return (
      name !== undefined &&
      (ts.isIdentifier(name) || ts.isStringLiteral(name)) &&
      ['testTimeout', 'hookTimeout', 'retry'].includes(name.text)
    );
  });
}

function observesRecorder(node: ts.Node, source: ts.SourceFile) {
  const inspect: (candidate: ts.Node) => boolean = (candidate) => {
    if (ts.isCallExpression(candidate)) {
      const matcher = member(candidate.expression);
      if (
        matcher !== undefined &&
        (matcher.name.startsWith('toHaveBeenCalled') ||
          (matcher.name === 'toHaveLength' && recorderExpectation.test(matcher.owner.getText(source))))
      ) {
        return true;
      }
    }
    if (ts.isPropertyAccessExpression(candidate) && candidate.name.text === 'mock') {
      return true;
    }
    return ts.forEachChild(candidate, (child) => (inspect(child) ? true : undefined)) === true;
  };
  return inspect(node);
}

function runnerViolation(method: string, node: ts.CallExpression, source: ts.SourceFile) {
  if (method === 'setConfig' && changesTestBudget(node.arguments[0])) {
    return 'do not set retry, testTimeout, or hookTimeout inside tests.';
  }
  const [callback] = node.arguments;
  if (method === 'waitFor' && callback !== undefined && observesRecorder(callback, source)) {
    return 'await the operation or a callback signal instead of polling recorded calls.';
  }
  if (rstestReplacements.has(method) || (spyCapable.has(method) && !isObservationOptions(node.arguments[1]))) {
    return 'use the real dependency or a host callback; spies must only observe.';
  }
  return method === 'fn' && hasImplementation(node)
    ? 'use the real dependency or a host callback; spies must only observe.'
    : undefined;
}

function getViolation(node: ts.CallExpression, source: ts.SourceFile, bindings: Bindings) {
  const { rstest, bun } = bindings;
  const callee = member(node.expression);
  if (callee !== undefined && binding(callee.owner, rstest)) {
    return runnerViolation(callee.name, node, source);
  }
  if (binding(node.expression, bindings.testingLibrary) === 'waitFor') {
    return runnerViolation('waitFor', node, source);
  }
  const bunModule = callee?.name === 'module' && binding(callee.owner, bun);
  return bunModule || (hasImplementation(node) && binding(node.expression, bun))
    ? 'use the real dependency or a host callback; spies must only observe.'
    : harnessViolation(node, bindings);
}

function checkTestFile(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const bindings = readBindings(source);
  const diagnostics: string[] = [];

  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node)) {
      recordBinding(node, bindings);
    } else if (ts.isCallExpression(node)) {
      const violation = getViolation(node, source, bindings);
      if (violation !== undefined) {
        const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source));
        diagnostics.push(`${file}:${line + 1}:${character + 1}: ${violation}`);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  const owner = detachedTestOwner(source);
  if (owner !== undefined) {
    diagnostics.push(`${file}:1:1: colocate this test with its implementation in ${owner}.`);
  }
  return diagnostics;
}

const files = process.argv.length > 2 ? process.argv.slice(2) : authoredFiles().filter((file) => testPath.test(file));
const diagnostics = files.flatMap(checkTestFile);
if (diagnostics.length > 0) {
  console.error(diagnostics.join('\n'));
  process.exitCode = 1;
} else {
  console.info('Rstest and Bun test policy passed.');
}
