import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const ROOT_DIR = path.resolve(process.cwd());

describe('Stage 2B.8.3 — CI Verification Assets & Migration Checksum Integrity', () => {
  it('01. scripts/db/migrations.sha256 matches all 15 immutable migration files exactly', () => {
    const manifestPath = path.join(ROOT_DIR, 'scripts/db/migrations.sha256');
    const lines = fs
      .readFileSync(manifestPath, 'utf8')
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);

    assert.equal(lines.length, 15, 'Expected exactly 15 migration checksum entries');

    for (let i = 0; i < lines.length; i += 1) {
      const match = lines[i]!.match(/^([a-f0-9]{64})  (migrations\/\d{3}_.+\.sql)$/);
      assert.ok(match, `Invalid checksum line format: ${lines[i]}`);
      const [, expectedSha, relPath] = match;
      const versionPrefix = String(i + 1).padStart(3, '0');
      assert.ok(
        relPath.startsWith(`migrations/${versionPrefix}_`),
        `Expected contiguous migration ${versionPrefix}, got ${relPath}`
      );
      const actualSha = crypto
        .createHash('sha256')
        .update(fs.readFileSync(path.join(ROOT_DIR, relPath)))
        .digest('hex');
      assert.equal(actualSha, expectedSha, `Migration checksum mismatch for ${relPath}`);
    }
  });

  it('02. GitHub Actions CI workflow covers Node 22, npm ci, Docker build/audit, PG16 migrations/tests, and cleanup without committing secrets', () => {
    const wfPath = path.join(ROOT_DIR, '.github/workflows/ci-verification.yml');
    const wf = fs.readFileSync(wfPath, 'utf8');

    assert.match(wf, /pull_request:/);
    assert.match(wf, /push:\s*\n\s*branches:\s*\n\s*-\s*main/);
    assert.match(wf, /node-version:\s*'22'/);
    assert.match(wf, /npm ci\b/);
    assert.match(wf, /npm test/);
    assert.match(wf, /npm run lint/);
    assert.match(wf, /npm run build/);
    assert.match(wf, /docker build\b/);
    assert.match(wf, /postgres:16/);
    assert.match(wf, /pg_isready/);
    assert.match(wf, /scripts\/db\/bootstrap_roles\.sql/);
    assert.match(wf, /node scripts\/db\/migrate\.mjs/);
    assert.match(wf, /scripts\/db\/tests\/010_stage2b1_security_validation\.sql/);
    assert.match(wf, /scripts\/db\/tests\/013_live_pg_http_integration\.ts/);
    assert.match(wf, /scripts\/db\/migrations\.sha256/);
    assert.match(wf, /scripts\/ci\/verify-docker-runtime\.mjs --phase=before-pg-down/);
    assert.match(wf, /scripts\/ci\/verify-docker-runtime\.mjs --phase=pg-down/);
    assert.match(wf, /scripts\/ci\/verify-docker-runtime\.mjs --phase=after-pg-up/);
    assert.match(wf, /scripts\/ci\/verify-docker-runtime\.mjs --phase=after-app-restart/);
    assert.match(wf, /if:\s*always\(\)/);
    assert.equal(wf.includes('docker push'), false, 'CI must never push images to a registry');
    assert.match(wf, /::add-mask::/);
  });

  it('03. Docker runtime CI helper fails closed on missing/invalid phase or non-loopback target URL', () => {
    const scriptPath = path.join(ROOT_DIR, 'scripts/ci/verify-docker-runtime.mjs');

    assert.throws(() => {
      execFileSync(process.execPath, [scriptPath, '--phase=pg-down'], {
        env: { ...process.env, CI_APP_BASE_URL: 'https://prod.example.com' },
        stdio: 'pipe',
      });
    }, /Command failed/);

    assert.throws(() => {
      execFileSync(process.execPath, [scriptPath, '--phase=invalid-phase'], {
        env: { ...process.env, CI_APP_BASE_URL: 'http://127.0.0.1:3000' },
        stdio: 'pipe',
      });
    }, /Command failed/);
  });
});
