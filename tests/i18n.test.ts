import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FALLBACK_LOCALE,
  I18N_NAMESPACES,
  SUPPORTED_LOCALES,
  applyI18nLanguage,
  detectSystemLocale,
  i18n,
  parseLanguageMode,
  resolveEffectiveLocale,
  resolveFormattingLocale,
  resolveLocaleTag,
  resolveTextDirection,
} from '@/i18n';
import { registerLocaleAdapter, resolveReservedLocaleAdapters } from '@/i18n/adapters';
import {
  formatCompactNumber,
  formatCpuUsage,
  formatCurrency,
  formatDateTime,
  formatDuration,
  formatFileSize,
  formatFullDate,
  formatLatencyMs,
  formatMemoryUsage,
  formatNetworkRate,
  formatNumber,
  formatPacketLoss,
  formatPercent,
  formatRelativeTime,
  formatRequestDuration,
  formatShortDate,
  formatTime,
  formatUptime,
} from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';

describe('Locale resolver and fallback rules', () => {
  it('resolves zh-CN, zh-TW, en-US variants and falls back safely', () => {
    expect(resolveLocaleTag('zh-CN')).toBe('zh-CN');
    expect(resolveLocaleTag('zh-SG')).toBe('zh-CN');
    expect(resolveLocaleTag('zh-Hans-CN')).toBe('zh-CN');
    expect(resolveLocaleTag('zh-TW')).toBe('zh-TW');
    expect(resolveLocaleTag('zh-HK')).toBe('zh-TW');
    expect(resolveLocaleTag('zh-MO')).toBe('zh-TW');
    expect(resolveLocaleTag('zh-Hant')).toBe('zh-TW');
    expect(resolveLocaleTag('en-US')).toBe('en-US');
    expect(resolveLocaleTag('en-GB')).toBe('en-US');
    expect(resolveLocaleTag('ja-JP')).toBeNull();
    expect(resolveLocaleTag('invalid locale!')).toBeNull();

    expect(detectSystemLocale(['fr-FR', 'de-DE'])).toBe(FALLBACK_LOCALE);
    expect(detectSystemLocale(['ja-JP', 'zh-HK'])).toBe('zh-TW');
    expect(parseLanguageMode('broken-value')).toBe('system');
  });

  it('keeps UI language and formatting locale logically separated and supports RTL detection', () => {
    expect(resolveEffectiveLocale('system', 'zh-TW')).toBe('zh-TW');
    expect(resolveEffectiveLocale('en-US', 'zh-CN')).toBe('en-US');
    expect(resolveFormattingLocale('en-US')).toBe('en-US');
    expect(resolveFormattingLocale('zh-CN', 'en-GB')).toBe('en-GB');
    expect(resolveTextDirection('zh-CN')).toBe('ltr');
    expect(resolveTextDirection('ar-SA')).toBe('rtl');
  });
});

describe('On-demand namespace loading and CLDR plurals', () => {
  it('loads all namespaces on demand across all supported locales and evaluates CLDR plurals', async () => {
    for (const locale of SUPPORTED_LOCALES) {
      const applied = await applyI18nLanguage(locale, I18N_NAMESPACES);
      expect(applied).toBe(true);
      expect(i18n.language).toBe(locale);
      for (const ns of I18N_NAMESPACES) {
        expect(i18n.hasResourceBundle(locale, ns)).toBe(true);
      }
    }

    await applyI18nLanguage('en-US', I18N_NAMESPACES);
    expect(i18n.t('settings:language.preview.selectedItems', { count: 1 })).toContain(
      '1 target item',
    );
    expect(i18n.t('settings:language.preview.selectedItems', { count: 5 })).toContain(
      '5 target items',
    );

    await applyI18nLanguage('zh-TW', I18N_NAMESPACES);
    expect(i18n.t('settings:language.preview.selectedItems', { count: 3 })).toContain('3');
  });
});

describe('Regional formatters (numbers, dates, SI/IEC sizes, byte/bit rates, metrics)', () => {
  it('formats numbers, percentages, compact numbers, and currency', () => {
    expect(formatNumber(12345.6, 'en-US')).toBe('12,345.6');
    expect(formatPercent(0.425, 'en-US', { maximumFractionDigits: 1 })).toBe('42.5%');
    expect(formatCompactNumber(1_500_000, 'en-US')).toMatch(/1\.5\s?M/i);
    expect(formatCurrency(99.5, 'en-US', 'USD')).toContain('$99.50');
  });

  it('formats dates, 12h/24h times, relative times, and durations', () => {
    const ref = Date.UTC(2026, 0, 15, 14, 30, 0);
    expect(formatFullDate(ref, 'en-US', 'UTC')).toContain('2026');
    expect(formatShortDate(ref, 'en-US', 'UTC')).toContain('26');
    expect(formatDateTime(ref, 'en-US', { dateStyle: 'short', timeZone: 'UTC' })).toContain('26');
    expect(formatTime(ref, 'en-US', { hour12: false, timeZone: 'UTC' })).toContain('14:30');
    expect(formatTime(ref, 'en-US', { hour12: true, timeZone: 'UTC' })).toMatch(/2:30\s?PM/i);
    expect(formatRelativeTime(ref - 10 * 60_000, 'en-US', ref)).toContain('10 minutes ago');
    expect(formatDuration(450, 'en-US')).toContain('450');
    expect(formatDuration(3_665_000, 'en-US')).toContain('1');
  });

  it('strictly distinguishes decimal SI vs binary IEC file sizes and byte vs bit network rates', () => {
    expect(formatFileSize(1024, 'en-US', { standard: 'binary' })).toBe('1 KiB');
    expect(formatFileSize(1000, 'en-US', { standard: 'decimal' })).toBe('1 KB');
    expect(formatFileSize(1_048_576, 'en-US', { standard: 'binary' })).toBe('1 MiB');
    expect(formatFileSize(1_000_000, 'en-US', { standard: 'decimal' })).toBe('1 MB');

    // 12,500,000 B/s == 12.5 MB/s == 100 Mbps
    expect(formatNetworkRate(12_500_000, 'en-US', { unit: 'byte' })).toBe('12.5 MB/s');
    expect(formatNetworkRate(12_500_000, 'en-US', { unit: 'bit' })).toBe('100 Mbps');
  });

  it('formats engineering metrics without distorting values', () => {
    expect(formatCpuUsage(34.8, 'en-US')).toBe('34.8%');
    expect(formatMemoryUsage(68.2, 'en-US')).toBe('68.2%');
    expect(formatLatencyMs(14.6, 'en-US')).toBe('14.6 ms');
    expect(formatPacketLoss(0.25, 'en-US')).toBe('0.25%');
    expect(formatRequestDuration(1420, 'en-US')).toBe('1.42 s');
    expect(formatUptime(90, 'en-US')).toContain('1');
  });
});

describe('Third-party locale adapters and cross-window LocaleStore invariants', () => {
  beforeEach(() => {
    useLocaleStore.setState({
      mode: 'system',
      systemLocale: 'zh-CN',
      resolvedLocale: 'zh-CN',
      formattingLocale: 'zh-CN',
      dir: 'ltr',
      loading: false,
      revision: 1,
      initialized: true,
      lastSyncSource: 'init',
      lastError: null,
    });
  });

  it('resolves reserved third-party locale mappings and notifies registered adapters cleanly', async () => {
    const spec = resolveReservedLocaleAdapters('zh-TW', 'zh-TW');
    expect(spec.monacoLocale.code).toBe('zh-tw');
    expect(spec.monacoLocale.strategy).toBe('scoped-reinit');
    expect(spec.echartsLocale.code).toBe('ZH');

    const listener = vi.fn();
    const unregister = registerLocaleAdapter({
      id: 'test-locale-adapter',
      strategy: 'live-update',
      onLocaleChange: listener,
    });

    await useLocaleStore.getState().setLanguageMode('en-US');
    expect(listener).toHaveBeenCalled();

    listener.mockClear();
    unregister();
    await useLocaleStore.getState().setLanguageMode('zh-CN');
    expect(listener).not.toHaveBeenCalled();
  });

  it('rejects out-of-order stale cross-window language updates and accepts newer revisions', async () => {
    useLocaleStore.setState({ revision: 5, mode: 'en-US', resolvedLocale: 'en-US' });

    await useLocaleStore.getState().applyRemoteLocaleState(
      {
        mode: 'zh-CN',
        systemLocale: 'zh-CN',
        resolvedLocale: 'zh-CN',
        formattingLocale: 'zh-CN',
        revision: 3,
        originWindow: 'locale-sync-preview',
      },
      'main',
    );
    expect(useLocaleStore.getState().mode).toBe('en-US');
    expect(useLocaleStore.getState().revision).toBe(5);

    await useLocaleStore.getState().applyRemoteLocaleState(
      {
        mode: 'zh-TW',
        systemLocale: 'zh-CN',
        resolvedLocale: 'zh-TW',
        formattingLocale: 'zh-TW',
        revision: 6,
        originWindow: 'locale-sync-preview',
      },
      'main',
    );
    expect(useLocaleStore.getState().mode).toBe('zh-TW');
    expect(useLocaleStore.getState().resolvedLocale).toBe('zh-TW');
    expect(useLocaleStore.getState().revision).toBe(6);
    expect(useLocaleStore.getState().lastSyncSource).toBe('cross-window');
  });
});
