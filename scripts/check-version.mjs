import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/;
const NUMERIC_UINT_RE = /^\d+$/;

function parseCargoPackageVersion(tomlContent) {
  let inPackageSection = false;

  for (const rawLine of tomlContent.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const sectionMatch = line.match(/^\[([^\]]+)\]/);
    if (sectionMatch) {
      inPackageSection = sectionMatch[1].trim() === 'package';
      continue;
    }

    if (!inPackageSection) {
      continue;
    }

    const versionMatch = line.match(/^version\s*=\s*"([^"]+)"(?:\s*#.*)?$/);
    if (versionMatch) {
      return versionMatch[1];
    }
  }

  return null;
}

function parseSemver(version) {
  if (typeof version !== 'string') {
    return null;
  }

  const match = version.match(SEMVER_RE);
  if (!match) {
    return null;
  }

  return {
    raw: version,
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? '',
    build: match[5] ?? '',
  };
}

function validateWixNumericVersion(versionStr, sourceLabel) {
  const parts = versionStr.split('.');
  if (parts.length < 3 || parts.length > 4 || parts.some((part) => !NUMERIC_UINT_RE.test(part))) {
    return `${sourceLabel} ("${versionStr}") must be numeric major.minor.patch[.build] for MSI builds.`;
  }

  const [major, minor, patch, build] = parts.map(Number);
  if (major > 255 || minor > 255 || patch > 65535 || (build !== undefined && build > 65535)) {
    return `${sourceLabel} ("${versionStr}") exceeds Windows MSI ProductVersion limits (<= 255.255.65535.65535).`;
  }

  return null;
}

function hasMsiTarget(tauriConfig) {
  const bundle = tauriConfig?.bundle;
  if (!bundle || bundle.active === false) {
    return false;
  }

  const targets = bundle.targets;
  if (targets === undefined || targets === 'all') {
    return true;
  }

  return Array.isArray(targets) && targets.includes('msi');
}

export function verifyVersions({ rootDir = process.cwd(), tag = null } = {}) {
  const errors = [];
  const packageJsonPath = join(rootDir, 'package.json');
  const tauriConfPath = join(rootDir, 'src-tauri', 'tauri.conf.json');
  const cargoTomlPath = join(rootDir, 'src-tauri', 'Cargo.toml');

  let packageJson;
  let tauriConf;
  let cargoToml;

  try {
    packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  } catch (err) {
    errors.push(`Failed to read package.json: ${err.message}`);
  }

  try {
    tauriConf = JSON.parse(readFileSync(tauriConfPath, 'utf8'));
  } catch (err) {
    errors.push(`Failed to read src-tauri/tauri.conf.json: ${err.message}`);
  }

  try {
    cargoToml = readFileSync(cargoTomlPath, 'utf8');
  } catch (err) {
    errors.push(`Failed to read src-tauri/Cargo.toml: ${err.message}`);
  }

  if (errors.length > 0) {
    return { ok: false, errors, version: null, prerelease: false };
  }

  const packageVersion = typeof packageJson.version === 'string' ? packageJson.version.trim() : '';
  const tauriVersion = typeof tauriConf.version === 'string' ? tauriConf.version.trim() : '';
  const cargoVersion = parseCargoPackageVersion(cargoToml)?.trim() ?? '';

  if (!packageVersion) {
    errors.push('Missing "version" in package.json.');
  }
  if (!tauriVersion) {
    errors.push('Missing "version" in src-tauri/tauri.conf.json.');
  }
  if (!cargoVersion) {
    errors.push('Missing [package].version in src-tauri/Cargo.toml.');
  }

  const parsedPackage = parseSemver(packageVersion);
  const parsedTauri = parseSemver(tauriVersion);
  const parsedCargo = parseSemver(cargoVersion);

  if (packageVersion && !parsedPackage) {
    errors.push(`Invalid SemVer in package.json: "${packageVersion}".`);
  }
  if (tauriVersion && !parsedTauri) {
    errors.push(`Invalid SemVer in src-tauri/tauri.conf.json: "${tauriVersion}".`);
  }
  if (cargoVersion && !parsedCargo) {
    errors.push(`Invalid SemVer in src-tauri/Cargo.toml: "${cargoVersion}".`);
  }

  if (
    packageVersion &&
    tauriVersion &&
    cargoVersion &&
    (packageVersion !== tauriVersion || packageVersion !== cargoVersion)
  ) {
    errors.push(
      `Version mismatch across manifests: package.json="${packageVersion}", tauri.conf.json="${tauriVersion}", Cargo.toml="${cargoVersion}".`,
    );
  }

  const resolvedVersion =
    packageVersion && packageVersion === tauriVersion && packageVersion === cargoVersion
      ? packageVersion
      : null;
  const parsedResolved = resolvedVersion ? parseSemver(resolvedVersion) : null;

  if (parsedResolved && hasMsiTarget(tauriConf)) {
    const wixVersion = tauriConf?.bundle?.windows?.wix?.version;
    if (typeof wixVersion === 'string' && wixVersion.trim().length > 0) {
      const wixError = validateWixNumericVersion(
        wixVersion.trim(),
        'bundle.windows.wix.version in src-tauri/tauri.conf.json',
      );
      if (wixError) {
        errors.push(wixError);
      }
    } else {
      const baseError = validateWixNumericVersion(
        `${parsedResolved.major}.${parsedResolved.minor}.${parsedResolved.patch}`,
        'MSI base version',
      );
      if (baseError) {
        errors.push(baseError);
      }

      if (parsedResolved.build) {
        if (!NUMERIC_UINT_RE.test(parsedResolved.build) || Number(parsedResolved.build) > 65535) {
          errors.push(
            `Version "${resolvedVersion}" has non-numeric or out-of-range build metadata for WiX MSI; set bundle.windows.wix.version (e.g. "${parsedResolved.major}.${parsedResolved.minor}.${parsedResolved.patch}").`,
          );
        }
      } else if (parsedResolved.prerelease) {
        if (
          !NUMERIC_UINT_RE.test(parsedResolved.prerelease) ||
          Number(parsedResolved.prerelease) > 65535
        ) {
          errors.push(
            `Version "${resolvedVersion}" has a non-numeric prerelease identifier unsupported by WiX MSI; set bundle.windows.wix.version (e.g. "${parsedResolved.major}.${parsedResolved.minor}.${parsedResolved.patch}").`,
          );
        }
      }
    }
  }

  if (tag !== null) {
    const normalizedTag = String(tag)
      .trim()
      .replace(/^refs\/tags\//, '');
    if (!normalizedTag.startsWith('v')) {
      errors.push(
        `Release tag "${normalizedTag}" must start with "v" (e.g. "v${resolvedVersion ?? '0.1.0'}").`,
      );
    } else {
      const tagVersion = normalizedTag.slice(1);
      if (!parseSemver(tagVersion)) {
        errors.push(`Release tag "${normalizedTag}" does not contain a valid SemVer version.`);
      } else if (resolvedVersion && tagVersion !== resolvedVersion) {
        errors.push(
          `Release tag "${normalizedTag}" does not match manifest version "${resolvedVersion}".`,
        );
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    version: resolvedVersion,
    prerelease: Boolean(parsedResolved?.prerelease),
  };
}

function parseCliArgs(argv) {
  const options = {
    rootDir: process.cwd(),
    tag: null,
    printVersion: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--tag') {
      const value = argv[i + 1];
      if (!value) {
        throw new Error('Missing value for --tag');
      }
      options.tag = value;
      i += 1;
    } else if (arg === '--root') {
      const value = argv[i + 1];
      if (!value) {
        throw new Error('Missing value for --root');
      }
      options.rootDir = resolve(value);
      i += 1;
    } else if (arg === '--print-version') {
      options.printVersion = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function main() {
  let options;
  try {
    options = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[version:check] ${err.message}`);
    process.exit(1);
  }

  const result = verifyVersions(options);
  if (!result.ok) {
    console.error(`[version:check] Failed with ${result.errors.length} issue(s):`);
    for (const issue of result.errors) {
      console.error(`  - ${issue}`);
    }
    process.exit(1);
  }

  if (options.printVersion) {
    console.log(result.version);
    return;
  }

  const tagSuffix = options.tag
    ? ` and tag "${options.tag.replace(/^refs\/tags\//, '')}" (prerelease=${result.prerelease})`
    : '';
  console.log(
    `[version:check] Passed: package.json, tauri.conf.json, and Cargo.toml match "${result.version}"${tagSuffix}.`,
  );
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main();
}
