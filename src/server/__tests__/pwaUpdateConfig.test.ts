import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const ROOT_DIR = path.resolve(process.cwd());

describe('Automatic Deployment & PWA Update System', () => {
  it('render.yaml enables autoDeploy on main using Docker and /api/health without secrets', () => {
    const yaml = fs.readFileSync(path.join(ROOT_DIR, 'render.yaml'), 'utf8');
    assert.match(yaml, /autoDeploy:\s*true/);
    assert.match(yaml, /branch:\s*main/);
    assert.match(yaml, /runtime:\s*docker/);
    assert.match(yaml, /healthCheckPath:\s*\/api\/health/);
    assert.match(yaml, /key:\s*DATABASE_URL\s*\n\s*sync:\s*false/);
    assert.match(yaml, /key:\s*DATABASE_URL_MIGRATOR\s*\n\s*sync:\s*false/);
    assert.doesNotMatch(yaml, /postgres(?:ql)?:\/\/|value:\s*["']?[^\n]*secret|PASSWORD|API_KEY/i);
  });

  it('dist/version.json is emitted and excluded from SW precache', () => {
    const versionPath = path.join(ROOT_DIR, 'dist/version.json');
    assert.ok(fs.existsSync(versionPath), 'Expected dist/version.json after build');
    const info = JSON.parse(fs.readFileSync(versionPath, 'utf8')) as {
      version?: string;
      buildId?: string;
      builtAt?: string;
    };
    assert.ok(typeof info.version === 'string' && info.version.length > 0);
    assert.ok(typeof info.buildId === 'string' && info.buildId.length > 0);
    assert.ok(typeof info.builtAt === 'string' && !Number.isNaN(Date.parse(info.builtAt)));

    const swPath = path.join(ROOT_DIR, 'dist/sw.js');
    assert.ok(fs.existsSync(swPath), 'Expected dist/sw.js after build');
    const sw = fs.readFileSync(swPath, 'utf8');
    assert.equal(
      sw.includes('"url":"version.json"'),
      false,
      'version.json must not be precached by the service worker'
    );
    assert.ok(sw.includes('SKIP_WAITING'), 'Service worker must support SKIP_WAITING activation');
  });

  it('server.ts serves sw.js, manifest.webmanifest, version.json, and index.html with no-store', () => {
    const serverSrc = fs.readFileSync(path.join(ROOT_DIR, 'server.ts'), 'utf8');
    for (const file of ['index.html', 'sw.js', 'registerSW.js', 'manifest.webmanifest', 'version.json']) {
      assert.ok(serverSrc.includes(`'${file}'`), `Expected ${file} in no-cache list`);
    }
    assert.match(serverSrc, /no-store,\s*no-cache,\s*must-revalidate/);
  });
});
