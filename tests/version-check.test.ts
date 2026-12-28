import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT_PATH = join(process.cwd(), 'scripts', 'check-version.mjs');
const tempDirs: string[] = [];

function createFixture({
  packageVersion = '0.1.0',
  tauriVersion = '0.1.0',
  cargoVersion = '0.1.0',
  wixVersion,
  targets = ['nsis', 'msi'],
}: {
  packageVersion?: string;
  tauriVersion?: string;
  cargoVersion?: string;
  wixVersion?: string;
  targets?: string[];
}) {
  const dir = mkdtempSync(join(tmpdir(), 'dt-version-check-'));
  tempDirs.push(dir);

  mkdirSync(join(dir, 'src-tauri'), { recursive: true });
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: 'desktop-tools', version: packageVersion }, null, 2),
    'utf8',
  );
  writeFileSync(
    join(dir, 'src-tauri', 'tauri.conf.json'),
    JSON.stringify(
      {
        productName: 'Desktop Tools',
        version: tauriVersion,
        bundle: {
          active: true,
          targets,
          windows: wixVersion ? { wix: { version: wixVersion } } : undefined,
        },
      },
      null,
      2,
    ),
    'utf8',
  );
  writeFileSync(
    join(dir, 'src-tauri', 'Cargo.toml'),
    [
      '[package]',
      'name = "desktop-tools"',
      `version = "${cargoVersion}"`,
      'edition = "2021"',
      '',
      '[dependencies]',
      'serde = { version = "1" }',
      '',
    ].join('\n'),
    'utf8',
  );

  return dir;
}

function runCheck(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
    encoding: 'utf8',
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('scripts/check-version.mjs', () => {
  it('passes for the current repository manifests', () => {
    const result = runCheck(['--print-version']);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('rejects mismatched versions across package.json, tauri.conf.json, and Cargo.toml', () => {
    const dir = createFixture({
      packageVersion: '0.2.0',
      tauriVersion: '0.2.0',
      cargoVersion: '0.1.0',
    });

    const result = runCheck(['--root', dir]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Version mismatch across manifests');
  });

  it('validates matching and mismatching release tags', () => {
    const dir = createFixture({
      packageVersion: '1.2.3',
      tauriVersion: '1.2.3',
      cargoVersion: '1.2.3',
    });

    const ok = runCheck(['--root', dir, '--tag', 'refs/tags/v1.2.3']);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('v1.2.3');

    const mismatch = runCheck(['--root', dir, '--tag', 'v1.2.4']);
    expect(mismatch.status).toBe(1);
    expect(mismatch.stderr).toContain('does not match manifest version');
  });

  it('requires bundle.windows.wix.version for non-numeric prerelease versions when MSI is enabled', () => {
    const withoutWixVersion = createFixture({
      packageVersion: '0.2.0-beta.1',
      tauriVersion: '0.2.0-beta.1',
      cargoVersion: '0.2.0-beta.1',
    });

    const failed = runCheck(['--root', withoutWixVersion, '--tag', 'v0.2.0-beta.1']);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain('bundle.windows.wix.version');

    const withWixVersion = createFixture({
      packageVersion: '0.2.0-beta.1',
      tauriVersion: '0.2.0-beta.1',
      cargoVersion: '0.2.0-beta.1',
      wixVersion: '0.2.0',
    });

    const passed = runCheck(['--root', withWixVersion, '--tag', 'v0.2.0-beta.1']);
    expect(passed.status).toBe(0);
    expect(passed.stdout).toContain('prerelease=true');
  });
});
