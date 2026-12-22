import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';

// Code boundaries of docs/features/F01-identity/spec.md, section 9.1.1.
const root = resolve(import.meta.dirname, '../..');

type Layer = 'domain' | 'use-case' | 'http';

function layerOf(file: string): Layer {
  if (file.startsWith('src/domain/')) return 'domain';
  if (/^src\/(services|db)\/|^src\/features\/[^/]+\/(service|query)\.ts$/.test(file)) {
    return 'use-case';
  }
  return 'http';
}

function violations(file: string, source: string): string[] {
  const layer = layerOf(file);
  if (layer === 'http') return [];

  return ts
    .preProcessFile(source, true, true)
    .importedFiles.map((imported) => imported.fileName)
    .filter((specifier) => {
      if (specifier.startsWith('.')) {
        const target = relative(root, resolve(root, dirname(file), specifier))
          .split(sep)
          .join('/')
          .replace(/\.js$/, '.ts');
        if (layer === 'domain') return !target.startsWith('src/domain/');
        return layerOf(target) === 'http' && /^src\/(web|features)\//.test(target);
      }
      // Domain rules may only use Node built-ins; use cases may use anything but Fastify.
      if (layer === 'domain') return !builtinModules.includes(specifier.replace(/^node:/, ''));
      return /^(fastify|@fastify\/.*)$/.test(specifier);
    })
    .map((specifier) => `${file} imports ${specifier}`);
}

function sourceFiles(dir: string): string[] {
  if (!existsSync(join(root, dir))) return [];
  return readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => `${dir}/${file.split(sep).join('/')}`);
}

describe('architecture', () => {
  test('source files respect the layer boundaries', () => {
    const files = sourceFiles('src');
    for (const layer of ['domain', 'use-case', 'http']) {
      expect(files.filter((file) => layerOf(file) === layer)).not.toHaveLength(0);
    }
    expect(files.flatMap((file) => violations(file, readFileSync(join(root, file), 'utf8')))).toEqual(
      [],
    );
  });

  test.each([
    ['src/domain/a/rule.ts', "import Fastify from 'fastify';"],
    ['src/domain/a/rule.ts', "import type { Pool } from 'pg';"],
    ['src/domain/a/rule.ts', "const pg = await import('pg');"],
    ['src/domain/a/rule.ts', "export * from '../../db/pool.js';"],
    ['src/services/a.ts', "import type { FastifyRequest } from 'fastify';"],
    ['src/db/a.ts', "import { render } from '../web/layout.js';"],
    ['src/features/a/query.ts', "import cookie from '@fastify/cookie';"],
    ['src/features/a/service.ts', "import { register } from './routes.js';"],
  ])('detects a forbidden import in %s: %s', (file, source) => {
    expect(violations(file, source)).toHaveLength(1);
  });

  test.each([
    ['src/domain/a/rule.ts', "import { randomBytes } from 'node:crypto'; import './other.js';"],
    ['src/services/a.ts', "import type { Pool } from 'pg'; import '../domain/a/rule.js';"],
    ['src/features/a/routes.ts', "import Fastify from 'fastify'; import './service.js';"],
    ['src/features/a/service.ts', "import '../b/query.js';"],
  ])('allows the imports of %s', (file, source) => {
    expect(violations(file, source)).toEqual([]);
  });
});
