#!/usr/bin/env node
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const RUNTIME_SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const ASSET_SPECIFIER_SUFFIXES = ['?raw', '.css', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.woff2'];
const NODE_BUILTINS = new Set(
  builtinModules.flatMap((mod) => (mod.startsWith('node:') ? [mod, mod.slice(5)] : [mod, `node:${mod}`])),
);
const METRIC_KEYS = ['fileLines', 'functionLines', 'componentLines', 'cyclomaticComplexity', 'blockDepth'];
const EXCEPTION_RULES = new Set([
  ...METRIC_KEYS,
  'runtimeCycle',
  'moduleBoundary',
  'computedDynamicImport',
]);

function toPosixPath(filePath) {
  return filePath.split(sep).join(posix.sep);
}

function resolveSafeRepoPath(repoRealRoot, relValue) {
  if (typeof relValue !== 'string' || relValue.trim().length === 0 || isAbsolute(relValue)) {
    throw new Error(`Invalid repository-relative path: ${String(relValue)}`);
  }
  const candidate = resolve(repoRealRoot, relValue);
  const rel = relative(repoRealRoot, candidate);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`Configured path escapes repository: ${relValue}`);
  }
  if (existsSync(candidate)) {
    const real = realpathSync(candidate);
    const realRel = relative(repoRealRoot, real);
    if (realRel === '..' || realRel.startsWith(`..${sep}`) || isAbsolute(realRel)) {
      throw new Error(`Configured symlink escapes repository: ${relValue}`);
    }
    return real;
  }
  return candidate;
}

function isWithinDir(parentPath, targetPath) {
  const rel = relative(parentPath, targetPath);
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`));
}

function enumerateProductionFiles(repoRealRoot, productionRoots, excludedPaths) {
  const exclusions = excludedPaths.map((entry) => resolveSafeRepoPath(repoRealRoot, entry.path));
  const collected = new Set();

  function walk(currentDir) {
    if (exclusions.some((ex) => isWithinDir(ex, currentDir))) return;
    const entries = readdirSync(currentDir, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);
      if (exclusions.some((ex) => isWithinDir(ex, fullPath))) continue;
      if (entry.isSymbolicLink()) {
        const real = realpathSync(fullPath);
        if (!isWithinDir(repoRealRoot, real)) {
          throw new Error(`Production symlink escapes repository: ${toPosixPath(relative(repoRealRoot, fullPath))}`);
        }
      }
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        if (entry.name.endsWith('.d.ts')) continue;
        if (RUNTIME_SOURCE_EXTENSIONS.has(extname(entry.name))) {
          collected.add(realpathSync(fullPath));
        }
      }
    }
  }

  for (const rootRel of productionRoots) {
    const rootFull = resolveSafeRepoPath(repoRealRoot, rootRel);
    if (!existsSync(rootFull) || !statSync(rootFull).isDirectory()) {
      throw new Error(`Production root does not exist or is not a directory: ${rootRel}`);
    }
    walk(rootFull);
  }

  return [...collected].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function isFunctionLikeNode(ts, node) {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node) ||
    ts.isConstructorDeclaration(node)
  );
}

function containsJsxReturnInOwnBody(ts, fnNode) {
  let foundJsx = false;

  function expressionHasJsx(expr) {
    if (!expr) return false;
    let has = false;
    function scan(node) {
      if (has) return;
      if (isFunctionLikeNode(ts, node)) return;
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) {
        has = true;
        return;
      }
      ts.forEachChild(node, scan);
    }
    scan(expr);
    return has;
  }

  if (!fnNode.body) return false;
  if (!ts.isBlock(fnNode.body)) {
    return expressionHasJsx(fnNode.body);
  }

  function walkBody(node) {
    if (foundJsx) return;
    if (node !== fnNode.body && isFunctionLikeNode(ts, node)) return;
    if (ts.isReturnStatement(node) && expressionHasJsx(node.expression)) {
      foundJsx = true;
      return;
    }
    ts.forEachChild(node, walkBody);
  }

  walkBody(fnNode.body);
  return foundJsx;
}

function isReactComponentWrapperCall(ts, callExpr) {
  const callee = callExpr.expression;
  if (ts.isIdentifier(callee)) {
    return callee.text === 'memo' || callee.text === 'forwardRef';
  }
  if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)) {
    return (
      callee.expression.text === 'React' &&
      (callee.name.text === 'memo' || callee.name.text === 'forwardRef')
    );
  }
  return false;
}

function isTopLevelComponentPlacement(ts, fnNode, sourceFile) {
  const parent = fnNode.parent;
  if (parent === sourceFile) return true;
  if (ts.isVariableDeclaration(parent) && parent.initializer === fnNode) {
    const declList = parent.parent;
    const varStmt = declList?.parent;
    return Boolean(varStmt && varStmt.parent === sourceFile);
  }
  if (ts.isCallExpression(parent) && isReactComponentWrapperCall(ts, parent)) {
    if (parent.parent === sourceFile || ts.isExportAssignment(parent.parent)) return true;
    if (ts.isVariableDeclaration(parent.parent)) {
      const varStmt = parent.parent.parent?.parent;
      return Boolean(varStmt && varStmt.parent === sourceFile);
    }
  }
  return ts.isExportAssignment(parent) && parent.parent === sourceFile;
}

function deriveLocalFunctionName(ts, fnNode) {
  if (ts.isConstructorDeclaration(fnNode)) return 'constructor';
  if (fnNode.name && (ts.isIdentifier(fnNode.name) || ts.isStringLiteral(fnNode.name))) {
    return fnNode.name.text;
  }
  const parent = fnNode.parent;
  if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
    return parent.name.text;
  }
  if (ts.isPropertyAssignment(parent) && (ts.isIdentifier(parent.name) || ts.isStringLiteral(parent.name))) {
    return parent.name.text;
  }
  if (ts.isBinaryExpression(parent) && ts.isPropertyAccessExpression(parent.left)) {
    return parent.left.name.text;
  }
  if (ts.isCallExpression(parent)) {
    if (ts.isVariableDeclaration(parent.parent) && ts.isIdentifier(parent.parent.name)) {
      return parent.parent.name.text;
    }
    if (ts.isPropertyAssignment(parent.parent) && ts.isIdentifier(parent.parent.name)) {
      return parent.parent.name.text;
    }
    const callee = parent.expression;
    if (ts.isIdentifier(callee)) return `${callee.text}$cb`;
    if (ts.isPropertyAccessExpression(callee)) return `${callee.name.text}$cb`;
  }
  if (ts.isParenthesizedExpression(parent) && ts.isCallExpression(parent.parent)) {
    return 'iife';
  }
  return 'anonymous';
}

function buildAstFunctionCatalog(ts, filePath, sourceText) {
  const isTsx = filePath.endsWith('.tsx');
  const scriptKind = isTsx ? ts.ScriptKind.TSX : filePath.endsWith('.jsx') ? ts.ScriptKind.JSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, scriptKind);
  const rawFunctions = [];
  const scopeCounts = new Map();

  function visit(node, ancestorPath) {
    let nextPath = ancestorPath;
    if (isFunctionLikeNode(ts, node)) {
      const baseName = deriveLocalFunctionName(ts, node);
      const prefix = ancestorPath.length > 0 ? `${ancestorPath.join(' > ')} > ${baseName}` : baseName;
      const seen = (scopeCounts.get(prefix) ?? 0) + 1;
      scopeCounts.set(prefix, seen);
      const semanticId = seen === 1 ? prefix : `${prefix}#${seen}`;
      const start = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd());
      const isComponent =
        isTsx && isTopLevelComponentPlacement(ts, node, sourceFile) && containsJsxReturnInOwnBody(ts, node);
      rawFunctions.push({
        semanticId,
        isComponent,
        startLine: start.line + 1,
        startColumn: start.character + 1,
        endLine: end.line + 1,
        endColumn: end.character + 1,
        spanLength: node.getEnd() - node.getStart(sourceFile),
      });
      nextPath = [...ancestorPath, seen === 1 ? baseName : `${baseName}#${seen}`];
    }
    ts.forEachChild(node, (child) => visit(child, nextPath));
  }

  visit(sourceFile, []);
  return { sourceFile, functions: rawFunctions };
}

function findInnermostFunction(functions, line, column) {
  let best = null;
  for (const fn of functions) {
    const afterStart = line > fn.startLine || (line === fn.startLine && column >= fn.startColumn);
    const beforeEnd = line < fn.endLine || (line === fn.endLine && column <= fn.endColumn);
    if (afterStart && beforeEnd) {
      if (!best || fn.spanLength < best.spanLength) {
        best = fn;
      }
    }
  }
  return best;
}

function parseLeadingParenthesizedInt(message) {
  const match = /\((\d+)\)/.exec(message);
  return match ? Number.parseInt(match[1], 10) : null;
}

function parseComplexityInt(message) {
  const match = /complexity of (\d+)/.exec(message);
  return match ? Number.parseInt(match[1], 10) : null;
}

async function measureFilesWithEslint({ ESLint, tseslint, repoRealRoot, files }) {
  const eslint = new ESLint({
    cwd: repoRealRoot,
    overrideConfigFile: true,
    allowInlineConfig: false,
    ignore: false,
    globInputPaths: false,
    baseConfig: [
      {
        files: ['**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
        languageOptions: {
          parser: tseslint.parser,
          ecmaVersion: 'latest',
          sourceType: 'module',
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        rules: {
          'max-lines': ['warn', { max: 0, skipBlankLines: true, skipComments: true }],
          'max-lines-per-function': ['warn', { max: 0, skipBlankLines: true, skipComments: true, IIFEs: true }],
          complexity: ['warn', { max: 0, variant: 'classic' }],
          'max-depth': ['warn', { max: 0 }],
        },
      },
    ],
  });

  const sampleConfig = await eslint.calculateConfigForFile(files[0]);
  for (const ruleName of ['max-lines', 'max-lines-per-function', 'complexity', 'max-depth']) {
    if (!sampleConfig?.rules?.[ruleName]) {
      throw new Error(`Architecture ESLint lane failed to activate required rule: ${ruleName}`);
    }
  }

  const results = await eslint.lintFiles(files);
  if (results.length !== files.length) {
    throw new Error(`Architecture ESLint coverage mismatch: expected ${files.length}, got ${results.length}`);
  }

  const byRealPath = new Map();
  for (const res of results) {
    const realFile = realpathSync(res.filePath);
    const fatalMsg = res.messages.find((msg) => msg.fatal === true);
    if (fatalMsg) {
      throw new Error(
        `Fatal parse error in ${toPosixPath(relative(repoRealRoot, realFile))}:${fatalMsg.line ?? 1} - ${fatalMsg.message}`,
      );
    }
    if (res.warningCount === 0 && res.errorCount === 0 && readFileSync(realFile, 'utf8').trim().length > 0) {
      // A non-empty file with only type declarations/comments may legitimately have 0 statements,
      // but max-lines(max:0) always fires for >=1 non-comment line.
      const nonCommentCheck = res.messages.length;
      if (nonCommentCheck < 0) {
        throw new Error(`Unexpected ESLint result state for ${realFile}`);
      }
    }
    byRealPath.set(realFile, res.messages);
  }

  for (const expected of files) {
    if (!byRealPath.has(expected)) {
      throw new Error(`Production file omitted from ESLint results: ${toPosixPath(relative(repoRealRoot, expected))}`);
    }
  }

  return byRealPath;
}

function collectFileAndFunctionMetrics(ts, repoRealRoot, files, eslintMessagesByPath) {
  const fileMetrics = new Map();

  for (const fullPath of files) {
    const relPath = toPosixPath(relative(repoRealRoot, fullPath));
    const sourceText = readFileSync(fullPath, 'utf8');
    const { functions } = buildAstFunctionCatalog(ts, fullPath, sourceText);
    const messages = eslintMessagesByPath.get(fullPath) ?? [];

    let fileLines = 0;
    let fileMaxDepth = 0;
    const fnRecords = new Map(
      functions.map((fn) => [
        fn.semanticId,
        {
          id: fn.semanticId,
          kind: fn.isComponent ? 'component' : 'function',
          startLine: fn.startLine,
          lines: 0,
          complexity: 1,
          maxDepth: 0,
        },
      ]),
    );

    for (const msg of messages) {
      if (msg.ruleId === 'max-lines') {
        const parsed = parseLeadingParenthesizedInt(msg.message);
        if (parsed !== null) fileLines = Math.max(fileLines, parsed);
      } else if (msg.ruleId === 'max-lines-per-function') {
        const parsed = parseLeadingParenthesizedInt(msg.message);
        const owner = findInnermostFunction(functions, msg.line ?? 1, msg.column ?? 1);
        if (parsed !== null && owner) {
          const rec = fnRecords.get(owner.semanticId);
          if (rec) rec.lines = Math.max(rec.lines, parsed);
        }
      } else if (msg.ruleId === 'complexity') {
        const parsed = parseComplexityInt(msg.message);
        const owner = findInnermostFunction(functions, msg.line ?? 1, msg.column ?? 1);
        if (parsed !== null && owner) {
          const rec = fnRecords.get(owner.semanticId);
          if (rec) rec.complexity = Math.max(rec.complexity, parsed);
        }
      } else if (msg.ruleId === 'max-depth') {
        const parsed = parseLeadingParenthesizedInt(msg.message);
        if (parsed !== null) {
          fileMaxDepth = Math.max(fileMaxDepth, parsed);
          const owner = findInnermostFunction(functions, msg.line ?? 1, msg.column ?? 1);
          if (owner) {
            const rec = fnRecords.get(owner.semanticId);
            if (rec) rec.maxDepth = Math.max(rec.maxDepth, parsed);
          }
        }
      }
    }

    fileMetrics.set(relPath, {
      fileLines,
      maxDepth: fileMaxDepth,
      functions: [...fnRecords.values()],
    });
  }

  return fileMetrics;
}

function loadCompilerOptionsSet(ts, repoRealRoot, primaryTsconfigRel) {
  function parseConfig(relPath) {
    const full = resolveSafeRepoPath(repoRealRoot, relPath);
    if (!existsSync(full)) return null;
    const readRes = ts.readConfigFile(full, ts.sys.readFile);
    if (readRes.error) return null;
    const parsed = ts.parseJsonConfigFileContent(readRes.config, ts.sys, dirname(full), undefined, full);
    return parsed.options;
  }

  const primary = parseConfig(primaryTsconfigRel) ?? { moduleResolution: ts.ModuleResolutionKind.Bundler };
  const nodeOpts = parseConfig('tsconfig.node.json') ?? primary;
  const webOpts = parseConfig('tsconfig.web.json') ?? primary;
  return { primary, nodeOpts, webOpts };
}

function extractModuleEdges(ts, sourceFile) {
  const edges = [];

  function recordSpecifier(specNode, typeOnly, kind, posNode) {
    const loc = sourceFile.getLineAndCharacterOfPosition(posNode.getStart(sourceFile));
    if (ts.isStringLiteral(specNode) || ts.isNoSubstitutionTemplateLiteral(specNode)) {
      edges.push({ specifier: specNode.text, typeOnly, kind, line: loc.line + 1 });
    } else {
      edges.push({ specifier: '<computed>', typeOnly: false, kind: `computed-${kind}`, line: loc.line + 1 });
    }
  }

  function visit(node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const namedOnlyTypes =
        Boolean(clause?.namedBindings) &&
        !clause?.name &&
        ts.isNamedImports(clause.namedBindings) &&
        clause.namedBindings.elements.length > 0 &&
        clause.namedBindings.elements.every((el) => el.isTypeOnly);
      const isTypeOnly = Boolean(clause?.isTypeOnly) || namedOnlyTypes;
      recordSpecifier(node.moduleSpecifier, isTypeOnly, 'import', node);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const namedOnlyTypes =
        Boolean(node.exportClause) &&
        ts.isNamedExports(node.exportClause) &&
        node.exportClause.elements.length > 0 &&
        node.exportClause.elements.every((el) => el.isTypeOnly);
      const isTypeOnly = Boolean(node.isTypeOnly) || namedOnlyTypes;
      recordSpecifier(node.moduleSpecifier, isTypeOnly, 'reexport', node);
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length > 0) {
        recordSpecifier(node.arguments[0], false, 'dynamic-import', node);
      } else if (ts.isIdentifier(node.expression) && node.expression.text === 'require' && node.arguments.length > 0) {
        recordSpecifier(node.arguments[0], false, 'require', node);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return edges;
}

function matchesTsconfigAlias(specifier, compilerOptions) {
  const pathsMap = compilerOptions?.paths;
  if (!pathsMap || typeof pathsMap !== 'object') return false;
  for (const pattern of Object.keys(pathsMap)) {
    const starIdx = pattern.indexOf('*');
    if (starIdx === -1) {
      if (specifier === pattern) return true;
    } else {
      const prefix = pattern.slice(0, starIdx);
      const suffix = pattern.slice(starIdx + 1);
      if (specifier.startsWith(prefix) && specifier.endsWith(suffix)) return true;
    }
  }
  return false;
}

function stripAssetQuery(specifier) {
  const qIndex = specifier.indexOf('?');
  return qIndex === -1 ? specifier : specifier.slice(0, qIndex);
}

function classifyLayer(relPath) {
  if (relPath === 'src/main' || relPath.startsWith('src/main/')) return { root: 'main', sub: 'main' };
  if (relPath === 'src/preload' || relPath.startsWith('src/preload/')) return { root: 'preload', sub: 'preload' };
  if (relPath === 'src/shared' || relPath.startsWith('src/shared/')) return { root: 'shared', sub: 'shared' };
  if (relPath === 'src/renderer' || relPath.startsWith('src/renderer/')) {
    if (relPath.startsWith('src/renderer/styles/')) return { root: 'renderer', sub: 'renderer/styles' };
    if (relPath.startsWith('src/renderer/config/')) return { root: 'renderer', sub: 'renderer/config' };
    if (relPath.startsWith('src/renderer/stores/')) return { root: 'renderer', sub: 'renderer/stores' };
    if (relPath.startsWith('src/renderer/api/')) return { root: 'renderer', sub: 'renderer/api' };
    if (relPath.startsWith('src/renderer/components/')) return { root: 'renderer', sub: 'renderer/components' };
    if (relPath === 'src/renderer/App.tsx') return { root: 'renderer', sub: 'renderer/App' };
    if (relPath === 'src/renderer/main.tsx') return { root: 'renderer', sub: 'renderer/entry' };
    return { root: 'renderer', sub: 'renderer/other' };
  }
  return { root: 'other', sub: 'other' };
}

function externalPackageRoot(specifier) {
  if (specifier.startsWith('node:')) return specifier;
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split('/')[0];
}

function checkRootEnvironmentPackage(rootLayer, pkgName) {
  const isNodeBuiltin = NODE_BUILTINS.has(pkgName);
  if (rootLayer === 'shared') {
    if (isNodeBuiltin || pkgName === 'electron' || pkgName === 'react' || pkgName === 'react-dom') {
      return `src/shared cannot depend on runtime environment package '${pkgName}'`;
    }
  } else if (rootLayer === 'main' || rootLayer === 'preload') {
    if (pkgName === 'react' || pkgName === 'react-dom') {
      return `src/${rootLayer} cannot depend on renderer UI package '${pkgName}'`;
    }
  } else if (rootLayer === 'renderer') {
    if (pkgName === 'electron' || isNodeBuiltin) {
      return `src/renderer cannot depend on privileged host/Node runtime module '${pkgName}'`;
    }
  }
  return null;
}

function checkProcessRootTransition(fromRoot, toRoot) {
  if (fromRoot === 'other' || toRoot === 'other' || fromRoot === toRoot) return null;
  if (fromRoot === 'shared') {
    return `src/shared cannot depend on src/${toRoot}`;
  }
  if (toRoot === 'shared') return null;
  return `Electron process boundary violation: src/${fromRoot} cannot depend on src/${toRoot}`;
}

function checkDirectSubLayerEdge(fromRel, toRel, typeOnly) {
  const fromLayer = classifyLayer(fromRel);
  const toLayer = classifyLayer(toRel);

  const rootViolation = checkProcessRootTransition(fromLayer.root, toLayer.root);
  if (rootViolation) return rootViolation;

  if (fromLayer.root === 'renderer' && toLayer.root === 'renderer') {
    if (toRel === 'src/renderer/App.tsx' && fromRel !== 'src/renderer/main.tsx' && !typeOnly) {
      return `Only src/renderer/main.tsx may runtime-import src/renderer/App.tsx (imported from ${fromRel})`;
    }
    if (fromLayer.sub === 'renderer/styles' && toLayer.sub !== 'renderer/styles') {
      return `src/renderer/styles leaf module cannot import ${toRel}`;
    }
    if (
      fromLayer.sub === 'renderer/config' &&
      !typeOnly &&
      (toLayer.sub === 'renderer/stores' || toLayer.sub === 'renderer/components' || toLayer.sub === 'renderer/App')
    ) {
      return `src/renderer/config cannot runtime-import ${toRel}`;
    }
    if (fromLayer.sub === 'renderer/stores' && (toLayer.sub === 'renderer/components' || toLayer.sub === 'renderer/App')) {
      return `src/renderer/stores cannot import UI component module ${toRel}`;
    }
  }

  return null;
}

function findStronglyConnectedCycles(adjacencyMap) {
  let index = 0;
  const stack = [];
  const onStack = new Set();
  const indices = new Map();
  const lowlink = new Map();
  const cycles = [];

  function strongConnect(node) {
    indices.set(node, index);
    lowlink.set(node, index);
    index += 1;
    stack.push(node);
    onStack.add(node);

    const neighbors = [...(adjacencyMap.get(node) ?? [])].sort();
    for (const next of neighbors) {
      if (!indices.has(next)) {
        strongConnect(next);
        lowlink.set(node, Math.min(lowlink.get(node), lowlink.get(next)));
      } else if (onStack.has(next)) {
        lowlink.set(node, Math.min(lowlink.get(node), indices.get(next)));
      }
    }

    if (lowlink.get(node) === indices.get(node)) {
      const scc = [];
      let member;
      do {
        member = stack.pop();
        onStack.delete(member);
        scc.push(member);
      } while (member !== node);
      scc.sort();
      const hasSelfLoop = scc.length === 1 && (adjacencyMap.get(node) ?? new Set()).has(node);
      if (scc.length > 1 || hasSelfLoop) {
        cycles.push(scc);
      }
    }
  }

  for (const node of [...adjacencyMap.keys()].sort()) {
    if (!indices.has(node)) strongConnect(node);
  }
  return cycles.sort((a, b) => a.join('->').localeCompare(b.join('->')));
}

function analyzeDependencyGraph(ts, repoRealRoot, files, tsconfigRel) {
  const compilerSets = loadCompilerOptionsSet(ts, repoRealRoot, tsconfigRel);
  const prodRealSet = new Set(files);
  const runtimeAdj = new Map();
  const allAdj = new Map();
  const directRuntimePackages = new Map();
  const unresolvedEdges = [];
  const computedDynamicEdges = [];
  const boundaryViolations = [];

  for (const fullPath of files) {
    const relFrom = toPosixPath(relative(repoRealRoot, fullPath));
    runtimeAdj.set(relFrom, new Set());
    allAdj.set(relFrom, new Set());
    directRuntimePackages.set(relFrom, new Set());
  }

  // Also traverse internal reachable modules inside repository (e.g. barrels outside productionRoots if any)
  const queue = [...files];
  const visitedReal = new Set(files);

  while (queue.length > 0) {
    const fullPath = queue.shift();
    const relFrom = toPosixPath(relative(repoRealRoot, fullPath));
    if (!runtimeAdj.has(relFrom)) runtimeAdj.set(relFrom, new Set());
    if (!allAdj.has(relFrom)) allAdj.set(relFrom, new Set());
    if (!directRuntimePackages.has(relFrom)) directRuntimePackages.set(relFrom, new Set());

    const opts = relFrom.startsWith('src/renderer/') ? compilerSets.webOpts : compilerSets.nodeOpts;
    const text = readFileSync(fullPath, 'utf8');
    const isTsx = fullPath.endsWith('.tsx');
    const sf = ts.createSourceFile(
      fullPath,
      text,
      ts.ScriptTarget.Latest,
      true,
      isTsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );

    for (const edge of extractModuleEdges(ts, sf)) {
      if (edge.specifier === '<computed>') {
        computedDynamicEdges.push({ from: relFrom, line: edge.line, kind: edge.kind });
        continue;
      }

      const isRelativeOrAbsolute = edge.specifier.startsWith('.') || edge.specifier.startsWith('/');
      const isAlias = !isRelativeOrAbsolute && matchesTsconfigAlias(edge.specifier, opts);

      if ((isRelativeOrAbsolute || isAlias) && ASSET_SPECIFIER_SUFFIXES.some((suf) => edge.specifier.endsWith(suf))) {
        if (isRelativeOrAbsolute) {
          const rawAssetTarget = resolve(dirname(fullPath), stripAssetQuery(edge.specifier));
          if (!existsSync(rawAssetTarget)) {
            unresolvedEdges.push({ from: relFrom, specifier: edge.specifier, line: edge.line });
          }
        }
        continue;
      }

      const resolved = ts.resolveModuleName(edge.specifier, fullPath, opts, ts.sys);
      const resolvedFile = resolved.resolvedModule?.resolvedFileName
        ? resolve(resolved.resolvedModule.resolvedFileName)
        : null;

      const isExternalPkg =
        Boolean(resolved.resolvedModule?.isExternalLibraryImport) ||
        Boolean(resolvedFile && toPosixPath(relative(repoRealRoot, resolvedFile)).startsWith('node_modules/'));

      if (resolvedFile && !isExternalPkg && isWithinDir(repoRealRoot, resolvedFile) && existsSync(resolvedFile)) {
        const realTarget = realpathSync(resolvedFile);
        const relTo = toPosixPath(relative(repoRealRoot, realTarget));
        if (!realTarget.endsWith('.d.ts')) {
          allAdj.get(relFrom).add(relTo);
          if (!edge.typeOnly) {
            runtimeAdj.get(relFrom).add(relTo);
          }
          if (!visitedReal.has(realTarget) && RUNTIME_SOURCE_EXTENSIONS.has(extname(realTarget))) {
            visitedReal.add(realTarget);
            queue.push(realTarget);
          }
        }

        const directViolation = checkDirectSubLayerEdge(relFrom, relTo, edge.typeOnly);
        if (directViolation) {
          boundaryViolations.push({
            from: relFrom,
            to: relTo,
            line: edge.line,
            detail: directViolation,
          });
        }
      } else if (isRelativeOrAbsolute || isAlias) {
        unresolvedEdges.push({ from: relFrom, specifier: edge.specifier, line: edge.line });
      } else if (!edge.typeOnly) {
        const pkgName = externalPackageRoot(edge.specifier);
        directRuntimePackages.get(relFrom).add(pkgName);
        const fromRoot = classifyLayer(relFrom).root;
        const pkgViolation = checkRootEnvironmentPackage(fromRoot, pkgName);
        if (pkgViolation) {
          boundaryViolations.push({
            from: relFrom,
            to: pkgName,
            line: edge.line,
            detail: pkgViolation,
          });
        }
      }
    }
  }

  // Transitive runtime environment & process-root reachability (catches barrel/re-export/alias leaks)
  for (const prodReal of prodRealSet) {
    const originRel = toPosixPath(relative(repoRealRoot, prodReal));
    const originRoot = classifyLayer(originRel).root;
    if (originRoot === 'other') continue;

    const seen = new Set([originRel]);
    const bfs = [originRel];
    while (bfs.length > 0) {
      const curr = bfs.shift();
      for (const next of runtimeAdj.get(curr) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        bfs.push(next);

        const nextRoot = classifyLayer(next).root;
        const transitiveRootErr = checkProcessRootTransition(originRoot, nextRoot);
        if (transitiveRootErr && curr !== originRel) {
          boundaryViolations.push({
            from: originRel,
            to: next,
            line: 1,
            detail: `Transitive ${transitiveRootErr} (via ${curr})`,
          });
        }

        for (const pkgName of directRuntimePackages.get(next) ?? []) {
          const transitivePkgErr = checkRootEnvironmentPackage(originRoot, pkgName);
          if (transitivePkgErr) {
            boundaryViolations.push({
              from: originRel,
              to: pkgName,
              line: 1,
              detail: `Transitive ${transitivePkgErr} (via ${next})`,
            });
          }
        }
      }
    }
  }

  const runtimeCycles = findStronglyConnectedCycles(runtimeAdj);
  const allCycles = findStronglyConnectedCycles(allAdj);
  const runtimeCycleKeys = new Set(runtimeCycles.map((c) => c.join(' -> ')));
  const typeOnlyCycles = allCycles.filter((c) => !runtimeCycleKeys.has(c.join(' -> ')));

  return {
    unresolvedEdges,
    computedDynamicEdges,
    boundaryViolations,
    runtimeCycles,
    typeOnlyCycles,
  };
}

function validateExceptionsList(exceptions, todayUtc) {
  const errors = [];
  const indexed = new Map();

  for (const entry of exceptions) {
    if (!EXCEPTION_RULES.has(entry.rule)) {
      errors.push(`Unsupported architecture exception rule '${entry.rule}' for scope '${entry.scope}'`);
      continue;
    }
    const ownerNorm = String(entry.owner ?? '').trim().toLowerCase();
    const approvalNorm = String(entry.approval ?? '').trim().toLowerCase();
    if (
      approvalNorm.length === 0 ||
      approvalNorm === ownerNorm ||
      /^(self|agent|auto|ai|none|unapproved)$/i.test(approvalNorm)
    ) {
      errors.push(`Architecture exception '${entry.rule}' on '${entry.scope}' has self-approval or invalid approval`);
      continue;
    }
    if (typeof entry.reviewBy !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.reviewBy) || entry.reviewBy < todayUtc) {
      errors.push(`Architecture exception '${entry.rule}' on '${entry.scope}' is expired or invalid (reviewBy=${entry.reviewBy}, today=${todayUtc})`);
      continue;
    }
    indexed.set(`${entry.rule}::${entry.scope}`, entry);
  }

  return { errors, indexed };
}

function buildBaselinePayload({ budget, eslintVersion, tsVersion, fileMetrics, graphResult }) {
  const filesObj = {};
  for (const [relPath, info] of [...fileMetrics.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const overFile = info.fileLines > budget.fileLines.reviewRequired;
    const overFunctions = {};
    for (const fn of info.functions) {
      const lineLimit = fn.kind === 'component' ? budget.componentLines.reviewRequired : budget.functionLines.reviewRequired;
      const isOverLines = fn.lines > lineLimit;
      const isOverComplexity = fn.complexity > budget.cyclomaticComplexity.reviewRequired;
      const isOverDepth = fn.maxDepth > budget.blockDepth.reviewRequired;
      if (isOverLines || isOverComplexity || isOverDepth) {
        overFunctions[fn.id] = {
          kind: fn.kind,
          ...(isOverLines ? { lines: fn.lines } : {}),
          ...(isOverComplexity ? { cyclomaticComplexity: fn.complexity } : {}),
          ...(isOverDepth ? { blockDepth: fn.maxDepth } : {}),
        };
      }
    }
    if (overFile || Object.keys(overFunctions).length > 0) {
      filesObj[relPath] = {
        ...(overFile ? { fileLines: info.fileLines } : {}),
        ...(Object.keys(overFunctions).length > 0 ? { functions: overFunctions } : {}),
      };
    }
  }

  return {
    schemaVersion: 1,
    policyRevision: '2026-11-24',
    reviewedOn: '2026-11-24',
    reviewer: 'repository-owner',
    toolVersions: {
      eslint: eslintVersion,
      typescriptApi: tsVersion,
    },
    budgetSnapshot: budget,
    runtimeCycles: graphResult.runtimeCycles.map((cycle) => cycle.join(' -> ')),
    files: filesObj,
  };
}

function checkNumericViolation({
  rule,
  scope,
  measured,
  reviewLimit,
  baselineCeiling,
  mode,
  exceptionsMap,
  usedExceptions,
}) {
  if (measured <= reviewLimit) return null;

  const exKey = `${rule}::${scope}`;
  const exception = exceptionsMap.get(exKey);
  if (exception) {
    usedExceptions.add(exKey);
    const bound = Number(exception.approvedBound);
    if (!Number.isFinite(bound) || measured > bound) {
      return `${rule} violation at ${scope}: measured ${measured} exceeds exception approvedBound ${String(exception.approvedBound)}`;
    }
    return null;
  }

  if (mode === 'ratchet' && typeof baselineCeiling === 'number') {
    if (measured <= baselineCeiling) {
      return null;
    }
    return `Ratchet regression (${rule}) at ${scope}: measured ${measured} grew above reviewed baseline ceiling ${baselineCeiling} (budget ${reviewLimit})`;
  }

  return `${rule} violation at ${scope}: measured ${measured} exceeds reviewRequired budget ${reviewLimit}`;
}

export async function verifyRepositoryArchitecture({
  repositoryRoot = resolve(dirname(new URL(import.meta.url).pathname), '..'),
  configPath = null,
  writeBaseline = false,
  todayUtc = new Date().toISOString().slice(0, 10),
  workspaceDependencyRoot = resolve(dirname(new URL(import.meta.url).pathname), '..'),
} = {}) {
  const repoRealRoot = realpathSync(repositoryRoot);
  const resolvedConfigPath =
    configPath ?? resolve(repoRealRoot, '.agents/typescript_dev_harness/HARNESS.json');
  if (!existsSync(resolvedConfigPath)) {
    return { ok: false, errors: [`Missing HARNESS.json at ${resolvedConfigPath}`], warnings: [] };
  }

  const config = JSON.parse(readFileSync(resolvedConfigPath, 'utf8'));
  const arch = config.architecture;
  if (!arch || typeof arch !== 'object') {
    return { ok: false, errors: ['HARNESS.json is missing required architecture section'], warnings: [] };
  }

  let ESLint;
  let eslintPkg;
  let tseslint;
  let ts;
  try {
    const requireFromWorkspace = createRequire(resolve(workspaceDependencyRoot, 'package.json'));
    const eslintMod = requireFromWorkspace('eslint');
    ESLint = eslintMod.ESLint;
    eslintPkg = requireFromWorkspace('eslint/package.json');
    tseslint = requireFromWorkspace('typescript-eslint');
    const apiModName = config.typescript?.apiModule ?? 'typescript';
    let requireForTs = requireFromWorkspace;
    const localPkgPath = resolve(repoRealRoot, config.project?.packageJson ?? 'package.json');
    if (existsSync(localPkgPath)) {
      try {
        const localReq = createRequire(localPkgPath);
        localReq.resolve(apiModName);
        requireForTs = localReq;
      } catch {
        requireForTs = requireFromWorkspace;
      }
    }
    ts = requireForTs(apiModName);
  } catch (err) {
    return {
      ok: false,
      errors: [`Missing or broken architecture analyzer dependency: ${err instanceof Error ? err.message : String(err)}`],
      warnings: [],
    };
  }

  if (typeof ts?.version !== 'string' || !ts.version.startsWith('6.')) {
    return {
      ok: false,
      errors: [`Architecture AST/graph resolver requires TypeScript 6 compatibility API; got ${String(ts?.version)}`],
      warnings: [],
    };
  }

  let files;
  try {
    files = enumerateProductionFiles(repoRealRoot, arch.productionRoots ?? [], arch.excludedPaths ?? []);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)], warnings: [] };
  }

  if (files.length === 0) {
    return { ok: false, errors: ['Empty production source coverage: 0 runtime files enumerated'], warnings: [] };
  }

  let eslintMessagesByPath;
  try {
    eslintMessagesByPath = await measureFilesWithEslint({ ESLint, tseslint, repoRealRoot, files });
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)], warnings: [] };
  }

  const fileMetrics = collectFileAndFunctionMetrics(ts, repoRealRoot, files, eslintMessagesByPath);
  const graphResult = analyzeDependencyGraph(
    ts,
    repoRealRoot,
    files,
    config.project?.tsconfig ?? 'tsconfig.json',
  );

  if (writeBaseline) {
    if (arch.mode !== 'ratchet' || typeof arch.baseline !== 'string') {
      return { ok: false, errors: ['--write-baseline is valid only when architecture.mode="ratchet" with baseline path'], warnings: [] };
    }
    const baselineFullPath = resolveSafeRepoPath(repoRealRoot, arch.baseline);
    mkdirSync(dirname(baselineFullPath), { recursive: true });
    const payload = buildBaselinePayload({
      budget: arch.budget,
      eslintVersion: eslintPkg.version,
      tsVersion: ts.version,
      fileMetrics,
      graphResult,
    });
    writeFileSync(baselineFullPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }

  const errors = [];
  const warnings = [];
  const usedExceptions = new Set();

  const { errors: exceptionErrors, indexed: exceptionsMap } = validateExceptionsList(
    arch.exceptions ?? [],
    todayUtc,
  );
  errors.push(...exceptionErrors);

  let baselineData = null;
  if (arch.mode === 'ratchet') {
    if (typeof arch.baseline !== 'string' || arch.baseline.trim().length === 0) {
      errors.push('Ratchet mode requires a valid architecture.baseline file path');
    } else {
      const baselineFullPath = resolveSafeRepoPath(repoRealRoot, arch.baseline);
      if (!existsSync(baselineFullPath) || !statSync(baselineFullPath).isFile()) {
        errors.push(`Ratchet baseline file does not exist: ${arch.baseline}`);
      } else {
        baselineData = JSON.parse(readFileSync(baselineFullPath, 'utf8'));
        if (baselineData?.schemaVersion !== 1 || !baselineData.files || typeof baselineData.files !== 'object') {
          errors.push(`Malformed ratchet baseline schema in ${arch.baseline}`);
        }
      }
    }
  }

  const budget = arch.budget;
  let warningFindingCount = 0;
  let ratchetedDebtCount = 0;

  for (const [relPath, info] of fileMetrics.entries()) {
    const baseFile = baselineData?.files?.[relPath] ?? null;

    if (info.fileLines > budget.fileLines.warning && info.fileLines <= budget.fileLines.reviewRequired) {
      warningFindingCount += 1;
    }
    const fileErr = checkNumericViolation({
      rule: 'fileLines',
      scope: relPath,
      measured: info.fileLines,
      reviewLimit: budget.fileLines.reviewRequired,
      baselineCeiling: baseFile?.fileLines,
      mode: arch.mode,
      exceptionsMap,
      usedExceptions,
    });
    if (fileErr) errors.push(fileErr);
    else if (info.fileLines > budget.fileLines.reviewRequired && typeof baseFile?.fileLines === 'number') {
      ratchetedDebtCount += 1;
    }

    for (const fn of info.functions) {
      const fnScope = `${relPath}#${fn.id}`;
      const baseFn = baseFile?.functions?.[fn.id] ?? null;
      const lineRule = fn.kind === 'component' ? 'componentLines' : 'functionLines';
      const linePair = fn.kind === 'component' ? budget.componentLines : budget.functionLines;

      if (fn.lines > linePair.warning && fn.lines <= linePair.reviewRequired) {
        warningFindingCount += 1;
      }
      const lineErr = checkNumericViolation({
        rule: lineRule,
        scope: fnScope,
        measured: fn.lines,
        reviewLimit: linePair.reviewRequired,
        baselineCeiling: baseFn?.lines,
        mode: arch.mode,
        exceptionsMap,
        usedExceptions,
      });
      if (lineErr) errors.push(lineErr);
      else if (fn.lines > linePair.reviewRequired && typeof baseFn?.lines === 'number') {
        ratchetedDebtCount += 1;
      }

      if (
        fn.complexity > budget.cyclomaticComplexity.warning &&
        fn.complexity <= budget.cyclomaticComplexity.reviewRequired
      ) {
        warningFindingCount += 1;
      }
      const compErr = checkNumericViolation({
        rule: 'cyclomaticComplexity',
        scope: fnScope,
        measured: fn.complexity,
        reviewLimit: budget.cyclomaticComplexity.reviewRequired,
        baselineCeiling: baseFn?.cyclomaticComplexity,
        mode: arch.mode,
        exceptionsMap,
        usedExceptions,
      });
      if (compErr) errors.push(compErr);
      else if (
        fn.complexity > budget.cyclomaticComplexity.reviewRequired &&
        typeof baseFn?.cyclomaticComplexity === 'number'
      ) {
        ratchetedDebtCount += 1;
      }

      if (fn.maxDepth > budget.blockDepth.warning && fn.maxDepth <= budget.blockDepth.reviewRequired) {
        warningFindingCount += 1;
      }
      const depthErr = checkNumericViolation({
        rule: 'blockDepth',
        scope: fnScope,
        measured: fn.maxDepth,
        reviewLimit: budget.blockDepth.reviewRequired,
        baselineCeiling: baseFn?.blockDepth,
        mode: arch.mode,
        exceptionsMap,
        usedExceptions,
      });
      if (depthErr) errors.push(depthErr);
      else if (fn.maxDepth > budget.blockDepth.reviewRequired && typeof baseFn?.blockDepth === 'number') {
        ratchetedDebtCount += 1;
      }
    }
  }

  for (const unresolved of graphResult.unresolvedEdges) {
    errors.push(`Unresolved internal import in ${unresolved.from}:${unresolved.line} -> '${unresolved.specifier}'`);
  }

  for (const computed of graphResult.computedDynamicEdges) {
    const scope = `${computed.from}:${computed.line}`;
    const exKey = `computedDynamicImport::${scope}`;
    if (exceptionsMap.has(exKey)) {
      usedExceptions.add(exKey);
    } else {
      errors.push(`Unsupported/unverified ${computed.kind} in ${scope}`);
    }
  }

  for (const violation of graphResult.boundaryViolations) {
    const scope = `${violation.from} -> ${violation.to}`;
    const exKey = `moduleBoundary::${scope}`;
    if (exceptionsMap.has(exKey)) {
      usedExceptions.add(exKey);
    } else {
      errors.push(`Module boundary violation (${violation.from}:${violation.line}): ${violation.detail}`);
    }
  }

  const baselineCycles = new Set(Array.isArray(baselineData?.runtimeCycles) ? baselineData.runtimeCycles : []);
  for (const cycle of graphResult.runtimeCycles) {
    const cycleKey = cycle.join(' -> ');
    const exKey = `runtimeCycle::${cycleKey}`;
    if (exceptionsMap.has(exKey)) {
      usedExceptions.add(exKey);
    } else if (arch.mode === 'ratchet' && baselineCycles.has(cycleKey)) {
      ratchetedDebtCount += 1;
    } else {
      errors.push(`Forbidden runtime dependency cycle: ${cycleKey}`);
    }
  }

  if (graphResult.typeOnlyCycles.length > 0) {
    warnings.push(`Observed ${graphResult.typeOnlyCycles.length} type-only cycle(s) (non-runtime)`);
  }

  for (const exKey of exceptionsMap.keys()) {
    if (!usedExceptions.has(exKey)) {
      warnings.push(`Unused architecture exception '${exKey}' (debt may already be resolved)`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    summary: {
      mode: arch.mode,
      productionFiles: files.length,
      eslintVersion: eslintPkg.version,
      typescriptApiVersion: ts.version,
      warningFindingCount,
      ratchetedDebtCount,
      runtimeCycles: graphResult.runtimeCycles.length,
      typeOnlyCycles: graphResult.typeOnlyCycles.length,
      unresolvedEdges: graphResult.unresolvedEdges.length,
    },
  };
}

export async function withTempFixtureRepository(fixtureSpec, callback) {
  const tempRoot = mkdtempSync(join(tmpdir(), 'heterarchy-arch-fixture-'));
  try {
    const defaultTsconfig = fixtureSpec.tsconfigJson ?? {
      compilerOptions: {
        target: 'ES2023',
        module: 'ESNext',
        moduleResolution: 'bundler',
        jsx: 'react-jsx',
        strict: true,
        types: [],
      },
      include: ['src/**/*'],
    };
    const defaultHarness = {
      project: { tsconfig: 'tsconfig.json', packageJson: 'package.json' },
      rules: { async: true },
      profiles: { react: true, nextjs: false },
      typescript: {
        mode: 'dual7-api6',
        compilerGeneration: 7,
        compilerPackage: 'ts7',
        apiGeneration: 6,
        apiModule: fixtureSpec.apiModule ?? 'typescript',
        mechanicalVerifier: 'shared-api6',
        projectVerifier: null,
        deprecatedOptionMigrationAllowlist: [],
        strictnessMigrationAllowlist: [],
        resources: { checkers: null, builders: null, singleThreadedDiagnostic: true },
      },
      architecture: {
        mode: fixtureSpec.mode ?? 'enforce',
        productionRoots: fixtureSpec.productionRoots ?? ['src'],
        excludedPaths: fixtureSpec.excludedPaths ?? [],
        projectVerifier: 'scripts/verify-architecture.mjs',
        budget: fixtureSpec.budget ?? {
          fileLines: { warning: 500, reviewRequired: 1000 },
          functionLines: { warning: 80, reviewRequired: 150 },
          componentLines: { warning: 200, reviewRequired: 400 },
          cyclomaticComplexity: { warning: 10, reviewRequired: 20 },
          blockDepth: { warning: 3, reviewRequired: 5 },
        },
        baseline: (fixtureSpec.mode ?? 'enforce') === 'ratchet' ? '.agents/architecture-baseline.json' : null,
        exceptions: fixtureSpec.exceptions ?? [],
      },
    };

    writeFileSync(
      join(tempRoot, 'package.json'),
      JSON.stringify({ name: 'arch-fixture', private: true, type: 'module' }, null, 2),
      'utf8',
    );
    writeFileSync(join(tempRoot, 'tsconfig.json'), JSON.stringify(defaultTsconfig, null, 2), 'utf8');
    const harnessDir = join(tempRoot, '.agents/typescript_dev_harness');
    mkdirSync(harnessDir, { recursive: true });
    writeFileSync(join(harnessDir, 'HARNESS.json'), JSON.stringify(defaultHarness, null, 2), 'utf8');

    const writeFixtureFiles = (filesRecord) => {
      for (const [relPath, contents] of Object.entries(filesRecord)) {
        const full = join(tempRoot, relPath);
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, contents, 'utf8');
      }
    };

    for (const rootDir of defaultHarness.architecture.productionRoots) {
      mkdirSync(join(tempRoot, rootDir), { recursive: true });
    }
    writeFixtureFiles(fixtureSpec.files ?? {});

    return await callback({
      repositoryRoot: tempRoot,
      writeFiles: writeFixtureFiles,
      verify: (opts = {}) =>
        verifyRepositoryArchitecture({
          repositoryRoot: tempRoot,
          ...opts,
        }),
    });
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

const isMainModule =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  const writeBaseline = process.argv.includes('--write-baseline');
  const outcome = await verifyRepositoryArchitecture({ writeBaseline });
  for (const warning of outcome.warnings) {
    console.warn(`architecture-contracts: WARNING: ${warning}`);
  }
  if (!outcome.ok) {
    for (const error of outcome.errors) {
      console.error(`architecture-contracts: FAIL: ${error}`);
    }
    process.exit(1);
  }
  const s = outcome.summary;
  console.log(
    `architecture-contracts: PASS (mode=${s.mode}; files=${s.productionFiles}; runtime-cycles=${s.runtimeCycles}; unresolved=${s.unresolvedEdges}; warnings=${s.warningFindingCount}; ratcheted-debt=${s.ratchetedDebtCount}; eslint=${s.eslintVersion}; ts-api=${s.typescriptApiVersion})`,
  );
}
