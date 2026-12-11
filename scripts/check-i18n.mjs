import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const ROOT_DIR = process.cwd();
const LOCALES_DIR = join(ROOT_DIR, 'src', 'i18n', 'locales');
const SRC_DIR = join(ROOT_DIR, 'src');

const SUPPORTED_LOCALES = ['zh-CN', 'zh-TW', 'en-US'];
const BASE_LOCALE = 'en-US';

const PLURAL_SUFFIX_RE = /_(zero|one|two|few|many|other)$/;
const VALID_SEGMENT_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const INTERPOLATION_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
const CJK_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/;

/**
 * Deprecated translation keys that must no longer exist in any locale bundle.
 * Add retired keys here when refactoring namespaces so stale entries are caught automatically.
 */
const DEPRECATED_KEYS = new Set(['common:ipc.notInTauriError']);

const errors = [];

function flattenEntries(obj, prefix = '', acc = new Map()) {
  for (const [key, value] of Object.entries(obj)) {
    if (!VALID_SEGMENT_RE.test(key)) {
      errors.push(`Invalid translation key segment "${key}" under "${prefix || '<root>'}"`);
    }
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      acc.set(fullKey, value);
    } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      flattenEntries(value, fullKey, acc);
    } else {
      errors.push(`Unsupported non-string value at key "${fullKey}"`);
    }
  }
  return acc;
}

function extractPlaceholders(text) {
  const names = new Set();
  for (const match of text.matchAll(INTERPOLATION_RE)) {
    if (match[1]) {
      names.add(match[1]);
    }
  }
  return Array.from(names).sort();
}

function stripPluralSuffix(key) {
  return key.replace(PLURAL_SUFFIX_RE, '');
}

function getPluralSuffix(key) {
  const m = key.match(PLURAL_SUFFIX_RE);
  return m ? m[1] : null;
}

function checkLocaleBundles() {
  const namespaceMap = new Map();
  const localeBundles = new Map();

  for (const locale of SUPPORTED_LOCALES) {
    const dir = join(LOCALES_DIR, locale);
    let files;
    try {
      files = readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort();
    } catch (err) {
      errors.push(`Missing locale directory "${locale}": ${err.message}`);
      continue;
    }

    namespaceMap.set(locale, files);
    const nsContents = new Map();

    for (const file of files) {
      const ns = file.replace(/\.json$/, '');
      const fullPath = join(dir, file);
      let parsed;
      try {
        parsed = JSON.parse(readFileSync(fullPath, 'utf8'));
      } catch (err) {
        errors.push(`Invalid JSON in ${relative(ROOT_DIR, fullPath)}: ${err.message}`);
        continue;
      }

      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        errors.push(`Root of ${relative(ROOT_DIR, fullPath)} must be a JSON object`);
        continue;
      }

      const entries = flattenEntries(parsed);
      for (const [key, text] of entries.entries()) {
        if (text.trim().length === 0) {
          errors.push(`Empty translation value: ${locale}/${ns}:${key}`);
        }
        const qualified = `${ns}:${key}`;
        if (DEPRECATED_KEYS.has(qualified)) {
          errors.push(`Deprecated translation key must be removed: ${locale}/${qualified}`);
        }
      }

      nsContents.set(ns, entries);
    }

    localeBundles.set(locale, nsContents);
  }

  // 1. Check namespace list parity across locales
  const baselineFiles = namespaceMap.get(BASE_LOCALE) ?? [];
  for (const locale of SUPPORTED_LOCALES) {
    const files = namespaceMap.get(locale) ?? [];
    if (files.join(',') !== baselineFiles.join(',')) {
      errors.push(
        `Namespace mismatch in "${locale}": expected [${baselineFiles.join(', ')}], got [${files.join(', ')}]`,
      );
    }
  }

  // 2. Check logical key parity, CLDR plural validity, and placeholder parity
  const baseNamespaces = localeBundles.get(BASE_LOCALE);
  if (!baseNamespaces) {
    return;
  }

  for (const [ns, baseEntries] of baseNamespaces.entries()) {
    const baseLogicalMap = new Map();
    for (const [key, value] of baseEntries.entries()) {
      const logicalKey = stripPluralSuffix(key);
      const group = baseLogicalMap.get(logicalKey) ?? [];
      group.push({ key, suffix: getPluralSuffix(key), value });
      baseLogicalMap.set(logicalKey, group);
    }

    // Verify English plural forms include both _one and _other when pluralized
    for (const [logicalKey, variants] of baseLogicalMap.entries()) {
      const suffixes = variants.map((v) => v.suffix).filter(Boolean);
      if (suffixes.length > 0 && (!suffixes.includes('one') || !suffixes.includes('other'))) {
        errors.push(
          `Incomplete English CLDR plural forms for ${BASE_LOCALE}/${ns}:${logicalKey} (found: ${suffixes.join(', ')})`,
        );
      }
    }

    for (const locale of SUPPORTED_LOCALES) {
      if (locale === BASE_LOCALE) continue;
      const targetEntries = localeBundles.get(locale)?.get(ns);
      if (!targetEntries) continue;

      const targetLogicalMap = new Map();
      for (const [key, value] of targetEntries.entries()) {
        const logicalKey = stripPluralSuffix(key);
        const group = targetLogicalMap.get(logicalKey) ?? [];
        group.push({ key, suffix: getPluralSuffix(key), value });
        targetLogicalMap.set(logicalKey, group);
      }

      for (const [logicalKey, baseVariants] of baseLogicalMap.entries()) {
        const targetVariants = targetLogicalMap.get(logicalKey);
        if (!targetVariants) {
          errors.push(`Missing translation key in "${locale}/${ns}": ${logicalKey}`);
          continue;
        }

        // Verify Chinese CLDR plural forms do not use unsupported plural suffixes
        if (locale.startsWith('zh')) {
          const baseIsPlural = baseVariants.some((v) => v.suffix !== null);
          for (const variant of targetVariants) {
            if (variant.suffix && variant.suffix !== 'other') {
              errors.push(
                `Invalid Chinese CLDR plural suffix "${variant.suffix}" in ${locale}/${ns}:${variant.key} (use "_other")`,
              );
            }
          }
          if (baseIsPlural && !targetVariants.some((v) => v.suffix === 'other')) {
            errors.push(
              `Expected "_other" plural form in ${locale}/${ns}:${logicalKey} to match pluralized English key`,
            );
          }
        }

        // Verify interpolation placeholders match across locales
        const basePlaceholders = new Set(baseVariants.flatMap((v) => extractPlaceholders(v.value)));
        const targetPlaceholders = new Set(
          targetVariants.flatMap((v) => extractPlaceholders(v.value)),
        );

        const baseSorted = Array.from(basePlaceholders).sort().join(',');
        const targetSorted = Array.from(targetPlaceholders).sort().join(',');
        if (baseSorted !== targetSorted) {
          errors.push(
            `Interpolation placeholder mismatch at ${locale}/${ns}:${logicalKey}: expected [${baseSorted}], got [${targetSorted}]`,
          );
        }
      }

      for (const logicalKey of targetLogicalMap.keys()) {
        if (!baseLogicalMap.has(logicalKey)) {
          errors.push(`Extra/unexpected translation key in "${locale}/${ns}": ${logicalKey}`);
        }
      }
    }
  }
}

function walkFiles(dir, results = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      walkFiles(full, results);
    } else {
      results.push(full);
    }
  }
  return results;
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function checkHardcodedUiCopy() {
  const files = walkFiles(SRC_DIR).filter((file) => {
    const ext = extname(file);
    if (ext !== '.tsx') return false;
    const rel = relative(ROOT_DIR, file).replace(/\\/g, '/');
    if (rel.startsWith('src/i18n/')) return false;
    return true;
  });

  const jsxTextRe = />([^<>{}]*[\u4e00-\u9fff\u3400-\u4dbf][^<>{}]*)</g;
  const jsxAttrRe =
    /\b(?:aria-label|title|placeholder|alt|label)\s*=\s*["']([^"']*[\u4e00-\u9fff\u3400-\u4dbf][^"']*)["']/g;

  for (const file of files) {
    const raw = readFileSync(file, 'utf8');
    if (raw.includes('i18n-ignore-file')) continue;

    const lines = raw.split(/\r?\n/);
    const stripped = stripComments(raw);
    const relPath = relative(ROOT_DIR, file).replace(/\\/g, '/');

    for (const regex of [jsxTextRe, jsxAttrRe]) {
      for (const match of stripped.matchAll(regex)) {
        const snippet = (match[1] ?? '').trim();
        if (!snippet || !CJK_RE.test(snippet)) continue;
        // Skip lines explicitly marked with i18n-ignore
        const matchingLine = lines.find((line) => line.includes(snippet));
        if (matchingLine?.includes('i18n-ignore')) continue;
        errors.push(`Hardcoded CJK UI copy detected in ${relPath}: "${snippet}"`);
      }
    }
  }
}

checkLocaleBundles();
checkHardcodedUiCopy();

if (errors.length > 0) {
  console.error(`\n[i18n:check] Failed with ${errors.length} issue(s):`);
  for (const item of errors) {
    console.error(`  - ${item}`);
  }
  process.exit(1);
}

console.log(
  `[i18n:check] Passed: ${SUPPORTED_LOCALES.length} locales verified (parity, CLDR plurals, placeholders, no deprecated keys, no hardcoded CJK UI copy).`,
);
