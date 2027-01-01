import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);

export function createMemoryLocalStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(k, String(v));
    },
    removeItem: (k) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
}

export function loadTsModule(filePath, options = {}) {
  const { cache = {}, mocks = {} } = options;
  const abs = path.resolve(filePath);
  if (cache[abs]) return cache[abs];

  for (const [suffix, mockExports] of Object.entries(mocks)) {
    if (abs.endsWith(path.normalize(suffix))) {
      cache[abs] = mockExports;
      return mockExports;
    }
  }

  const src = fs.readFileSync(abs, 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  cache[abs] = mod.exports;
  const fn = new Function('require', 'module', 'exports', out);
  fn(
    (spec) => {
      if (spec.startsWith('.')) {
        const target = path.resolve(path.dirname(abs), spec);
        if (fs.existsSync(target + '.ts')) {
          return loadTsModule(target + '.ts', { cache, mocks });
        }
        if (fs.existsSync(path.join(target, 'index.ts'))) {
          return loadTsModule(path.join(target, 'index.ts'), { cache, mocks });
        }
      }
      if (Object.prototype.hasOwnProperty.call(mocks, spec)) return mocks[spec];
      return require(spec);
    },
    mod,
    mod.exports
  );
  cache[abs] = mod.exports;
  return mod.exports;
}