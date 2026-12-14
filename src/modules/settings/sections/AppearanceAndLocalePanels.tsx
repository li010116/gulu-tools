import { Info, ShieldAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DensityPreview,
  DensitySelector,
  LanguageSelector,
  LocalePreview,
  MaterialSettingsSection,
  MotionSettingsSection,
  ThemePreview,
  ThemeSelector,
} from '@/components/settings';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useMaterialPreference } from '@/design-system/materials';
import {
  UI_FONT_SCALES,
  type MonoFontPreset,
  type UiFontPreset,
  type UiFontScale,
} from '@/design-system/themes';
import type {
  DateFormatMode,
  FileSizeStandardPref,
  NetworkRateUnitPref,
  TimeFormatMode,
} from '@/shared/ipc';
import {
  DEFAULT_ACCESSIBILITY_PREFS,
  DEFAULT_APPEARANCE_PREFS,
  DEFAULT_LOCALE_FORMAT_PREFS,
  useDensityStore,
  useEffectsStore,
  useLocaleStore,
  useSettingsStore,
  useThemeStore,
} from '@/stores';
import { AppearanceLivePreview } from '../components/AppearanceLivePreview';
import {
  AccentColorPicker,
  SettingRow,
  SettingSection,
} from '../components/SettingControlPrimitives';

export function AppearanceSettingsPanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation(['settingsCenter', 'theme', 'settings']);
  const themeMode = useThemeStore((s) => s.mode);
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const setThemeMode = useThemeStore((s) => s.setThemeMode);

  const densityMode = useDensityStore((s) => s.mode);
  const setDensityMode = useDensityStore((s) => s.setDensityMode);
  const resetDensityMode = useDensityStore((s) => s.resetDensityMode);

  const appearance = useSettingsStore((s) => s.appearance);
  const updateAppearance = useSettingsStore((s) => s.updateAppearance);
  const resetCategory = useSettingsStore((s) => s.resetCategory);

  const animatedIcons = useEffectsStore((s) => s.animatedIcons);
  const glassIcons = useEffectsStore((s) => s.glassIcons);
  const updateEffects = useEffectsStore((s) => s.updateEffects);

  return (
    <div className="space-y-(--dt-space-section)">
      <SettingSection
        description={t('settingsCenter:categoryDescriptions.appearance')}
        onResetSection={() => void resetCategory('appearance')}
        resetLabel={t('settingsCenter:common.resetCategory')}
        title={t('settingsCenter:sections.appearanceTheme')}
      >
        <SettingRow
          description={t('theme:section.description')}
          highlighted={highlightedId === 'setting-appearance-themeMode'}
          id="setting-appearance-themeMode"
          modified={themeMode !== 'system'}
          onReset={() => void setThemeMode('system')}
          title={t('theme:section.title')}
        >
          <ThemeSelector
            mode={themeMode}
            onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
            size="sm"
          />
        </SettingRow>

        <div className="py-3">
          <ThemePreview
            mode={themeMode}
            onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
            resolvedTheme={resolvedTheme}
          />
        </div>

        <SettingRow
          description={t('settingsCenter:items.appearance.accentColor.desc')}
          highlighted={highlightedId === 'setting-appearance-accentColor'}
          id="setting-appearance-accentColor"
          modified={appearance.accentColor !== DEFAULT_APPEARANCE_PREFS.accentColor}
          onReset={() =>
            void updateAppearance({ accentColor: DEFAULT_APPEARANCE_PREFS.accentColor })
          }
          title={t('settingsCenter:items.appearance.accentColor.title')}
        >
          <AccentColorPicker
            onChange={(accentColor) => void updateAppearance({ accentColor })}
            value={appearance.accentColor}
          />
        </SettingRow>

        <SettingRow
          description={t('settings:density.description')}
          highlighted={highlightedId === 'setting-appearance-densityMode'}
          id="setting-appearance-densityMode"
          modified={densityMode !== 'standard'}
          onReset={() => void resetDensityMode()}
          title={t('settings:density.title')}
        >
          <DensitySelector
            mode={densityMode}
            onSelectMode={(next) => void setDensityMode(next)}
            size="sm"
          />
        </SettingRow>
      </SettingSection>

      <SettingSection title={t('settingsCenter:sections.appearanceTypography')}>
        <SettingRow
          description={t('settingsCenter:items.appearance.uiFontPreset.desc')}
          highlighted={highlightedId === 'setting-appearance-uiFontPreset'}
          id="setting-appearance-uiFontPreset"
          modified={appearance.uiFontPreset !== DEFAULT_APPEARANCE_PREFS.uiFontPreset}
          onReset={() =>
            void updateAppearance({ uiFontPreset: DEFAULT_APPEARANCE_PREFS.uiFontPreset })
          }
          title={t('settingsCenter:items.appearance.uiFontPreset.title')}
        >
          <Select
            onValueChange={(val) => {
              if (val) void updateAppearance({ uiFontPreset: val as UiFontPreset });
            }}
            value={appearance.uiFontPreset}
          >
            <SelectTrigger className="w-48" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {(['system', 'segoe', 'yahei'] as const).map((preset) => (
                <SelectItem key={preset} value={preset}>
                  {t(`settingsCenter:appearance.uiFonts.${preset}`)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.appearance.uiFontScale.desc')}
          highlighted={highlightedId === 'setting-appearance-uiFontScale'}
          id="setting-appearance-uiFontScale"
          modified={appearance.uiFontScale !== DEFAULT_APPEARANCE_PREFS.uiFontScale}
          onReset={() =>
            void updateAppearance({ uiFontScale: DEFAULT_APPEARANCE_PREFS.uiFontScale })
          }
          title={t('settingsCenter:items.appearance.uiFontScale.title')}
        >
          <Select
            onValueChange={(val) => {
              if (val) void updateAppearance({ uiFontScale: Number(val) as UiFontScale });
            }}
            value={String(appearance.uiFontScale)}
          >
            <SelectTrigger className="w-36" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {UI_FONT_SCALES.map((scale) => (
                <SelectItem key={scale} value={String(scale)}>
                  {scale}%
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.appearance.monoFontPreset.desc')}
          highlighted={highlightedId === 'setting-appearance-monoFontPreset'}
          id="setting-appearance-monoFontPreset"
          modified={appearance.monoFontPreset !== DEFAULT_APPEARANCE_PREFS.monoFontPreset}
          onReset={() =>
            void updateAppearance({ monoFontPreset: DEFAULT_APPEARANCE_PREFS.monoFontPreset })
          }
          title={t('settingsCenter:items.appearance.monoFontPreset.title')}
        >
          <Select
            onValueChange={(val) => {
              if (val) void updateAppearance({ monoFontPreset: val as MonoFontPreset });
            }}
            value={appearance.monoFontPreset}
          >
            <SelectTrigger className="w-48" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {(['cascadia', 'jetbrains', 'consolas', 'system'] as const).map((preset) => (
                <SelectItem key={preset} value={preset}>
                  {t(`settingsCenter:appearance.monoFonts.${preset}`)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.appearance.editorFontSize.desc')}
          highlighted={highlightedId === 'setting-appearance-editorFontSize'}
          id="setting-appearance-editorFontSize"
          modified={appearance.editorFontSize !== DEFAULT_APPEARANCE_PREFS.editorFontSize}
          onReset={() =>
            void updateAppearance({ editorFontSize: DEFAULT_APPEARANCE_PREFS.editorFontSize })
          }
          title={t('settingsCenter:items.appearance.editorFontSize.title')}
        >
          <Select
            onValueChange={(val) => {
              if (val) void updateAppearance({ editorFontSize: Number(val) });
            }}
            value={String(appearance.editorFontSize)}
          >
            <SelectTrigger className="w-32" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {[11, 12, 13, 14, 15, 16, 18, 20].map((px) => (
                <SelectItem key={px} value={String(px)}>
                  {px}px
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:appearance.animatedIconsDesc')}
          modified={!animatedIcons}
          onReset={() => void updateEffects({ animatedIcons: true })}
          title={t('settingsCenter:appearance.animatedIconsTitle')}
        >
          <Switch
            checked={animatedIcons}
            onCheckedChange={(v) => void updateEffects({ animatedIcons: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:appearance.glassIconsDesc')}
          modified={!glassIcons}
          onReset={() => void updateEffects({ glassIcons: true })}
          title={t('settingsCenter:appearance.glassIconsTitle')}
        >
          <Switch
            checked={glassIcons}
            onCheckedChange={(v) => void updateEffects({ glassIcons: v })}
          />
        </SettingRow>
      </SettingSection>

      <AppearanceLivePreview accentColor={appearance.accentColor} densityMode={densityMode} />
      <DensityPreview activeMode={densityMode} onSelectMode={(next) => void setDensityMode(next)} />
    </div>
  );
}

export function LanguageRegionSettingsPanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation(['settingsCenter', 'settings']);
  const languageMode = useLocaleStore((s) => s.mode);
  const resolvedLocale = useLocaleStore((s) => s.resolvedLocale);
  const formattingLocale = useLocaleStore((s) => s.formattingLocale);
  const loading = useLocaleStore((s) => s.loading);
  const setLanguageMode = useLocaleStore((s) => s.setLanguageMode);

  const localeFormat = useSettingsStore((s) => s.localeFormat);
  const updateLocaleFormat = useSettingsStore((s) => s.updateLocaleFormat);
  const resetCategory = useSettingsStore((s) => s.resetCategory);

  return (
    <div className="space-y-(--dt-space-section)">
      <SettingSection
        description={t('settingsCenter:categoryDescriptions.locale')}
        onResetSection={() => void resetCategory('localeFormat')}
        resetLabel={t('settingsCenter:common.resetCategory')}
        title={t('settings:language.title')}
      >
        <SettingRow
          description={t('settings:language.description')}
          highlighted={highlightedId === 'setting-locale-languageMode'}
          id="setting-locale-languageMode"
          modified={languageMode !== 'system'}
          onReset={() => void setLanguageMode('system')}
          title={t('settings:language.title')}
        >
          <LanguageSelector
            loading={loading}
            mode={languageMode}
            onSelectMode={(next) => void setLanguageMode(next)}
            resolvedLocale={resolvedLocale}
            size="sm"
          />
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.locale.dateFormat.desc')}
          highlighted={highlightedId === 'setting-locale-dateFormat'}
          id="setting-locale-dateFormat"
          modified={localeFormat.dateFormat !== DEFAULT_LOCALE_FORMAT_PREFS.dateFormat}
          onReset={() =>
            void updateLocaleFormat({ dateFormat: DEFAULT_LOCALE_FORMAT_PREFS.dateFormat })
          }
          title={t('settingsCenter:items.locale.dateFormat.title')}
        >
          <Select
            onValueChange={(v) => {
              if (v) void updateLocaleFormat({ dateFormat: v as DateFormatMode });
            }}
            value={localeFormat.dateFormat}
          >
            <SelectTrigger className="w-44" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {(['locale', 'iso', 'short', 'medium', 'long'] as const).map((fmt) => (
                <SelectItem key={fmt} value={fmt}>
                  {t(`settingsCenter:locale.dateFormats.${fmt}`)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.locale.timeFormat.desc')}
          highlighted={highlightedId === 'setting-locale-timeFormat'}
          id="setting-locale-timeFormat"
          modified={localeFormat.timeFormat !== DEFAULT_LOCALE_FORMAT_PREFS.timeFormat}
          onReset={() =>
            void updateLocaleFormat({ timeFormat: DEFAULT_LOCALE_FORMAT_PREFS.timeFormat })
          }
          title={t('settingsCenter:items.locale.timeFormat.title')}
        >
          <Select
            onValueChange={(v) => {
              if (v) void updateLocaleFormat({ timeFormat: v as TimeFormatMode });
            }}
            value={localeFormat.timeFormat}
          >
            <SelectTrigger className="w-44" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {(['locale', '24h', '12h'] as const).map((fmt) => (
                <SelectItem key={fmt} value={fmt}>
                  {t(`settingsCenter:locale.timeFormats.${fmt}`)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.locale.fileSizeStandard.desc')}
          highlighted={highlightedId === 'setting-locale-fileSizeStandard'}
          id="setting-locale-fileSizeStandard"
          modified={localeFormat.fileSizeStandard !== DEFAULT_LOCALE_FORMAT_PREFS.fileSizeStandard}
          onReset={() =>
            void updateLocaleFormat({
              fileSizeStandard: DEFAULT_LOCALE_FORMAT_PREFS.fileSizeStandard,
            })
          }
          title={t('settingsCenter:items.locale.fileSizeStandard.title')}
        >
          <Select
            onValueChange={(v) => {
              if (v) void updateLocaleFormat({ fileSizeStandard: v as FileSizeStandardPref });
            }}
            value={localeFormat.fileSizeStandard}
          >
            <SelectTrigger className="w-48" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="binary">{t('settingsCenter:locale.fileSizes.binary')}</SelectItem>
              <SelectItem value="decimal">
                {t('settingsCenter:locale.fileSizes.decimal')}
              </SelectItem>
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.locale.networkRateUnit.desc')}
          highlighted={highlightedId === 'setting-locale-networkRateUnit'}
          id="setting-locale-networkRateUnit"
          modified={localeFormat.networkRateUnit !== DEFAULT_LOCALE_FORMAT_PREFS.networkRateUnit}
          onReset={() =>
            void updateLocaleFormat({
              networkRateUnit: DEFAULT_LOCALE_FORMAT_PREFS.networkRateUnit,
            })
          }
          title={t('settingsCenter:items.locale.networkRateUnit.title')}
        >
          <Select
            onValueChange={(v) => {
              if (v) void updateLocaleFormat({ networkRateUnit: v as NetworkRateUnitPref });
            }}
            value={localeFormat.networkRateUnit}
          >
            <SelectTrigger className="w-48" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="bit">{t('settingsCenter:locale.netRates.bit')}</SelectItem>
              <SelectItem value="byte">{t('settingsCenter:locale.netRates.byte')}</SelectItem>
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.locale.numberGrouping.desc')}
          highlighted={highlightedId === 'setting-locale-numberGrouping'}
          id="setting-locale-numberGrouping"
          modified={localeFormat.numberGrouping !== DEFAULT_LOCALE_FORMAT_PREFS.numberGrouping}
          onReset={() =>
            void updateLocaleFormat({ numberGrouping: DEFAULT_LOCALE_FORMAT_PREFS.numberGrouping })
          }
          title={t('settingsCenter:items.locale.numberGrouping.title')}
        >
          <Switch
            checked={localeFormat.numberGrouping}
            onCheckedChange={(v) => void updateLocaleFormat({ numberGrouping: v })}
          />
        </SettingRow>
      </SettingSection>

      <LocalePreview
        formattingLocale={formattingLocale}
        numberGrouping={localeFormat.numberGrouping}
        preferredDateFormat={localeFormat.dateFormat}
        preferredFileSizeStandard={localeFormat.fileSizeStandard}
        preferredNetworkRateUnit={localeFormat.networkRateUnit}
        preferredTimeFormat={localeFormat.timeFormat}
        resolvedLocale={resolvedLocale}
      />
    </div>
  );
}

export function MotionEffectsSettingsPanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation('settingsCenter');
  const effects = useEffectsStore();
  const materialState = useMaterialPreference();

  const dependencyWarnings: string[] = [];
  if (!effects.glassMaterials) {
    dependencyWarnings.push(t('effects.dependencies.glassDisabled'));
  }
  if (effects.lowPerformanceMode) {
    dependencyWarnings.push(t('effects.dependencies.lowPerformance'));
  }
  if (materialState.fallbackReason !== 'none') {
    dependencyWarnings.push(
      `${t('effects.dependencies.degradationReason')}: ${materialState.fallbackReason}`,
    );
  }

  return (
    <div className="space-y-(--dt-space-section)">
      <Alert variant={dependencyWarnings.length > 0 ? 'warning' : 'info'}>
        <Info aria-hidden="true" />
        <AlertTitle>
          {t('effects.activeTierTitle')}:{' '}
          <Badge className="ml-1 font-mono" size="sm" variant="outline">
            {materialState.effectiveQuality.toUpperCase()}
          </Badge>
        </AlertTitle>
        <AlertDescription>
          {dependencyWarnings.length > 0
            ? dependencyWarnings.join(' · ')
            : t('effects.allCapabilitiesNominal')}
        </AlertDescription>
      </Alert>

      <div id="setting-effects-motionMode">
        <MotionSettingsSection
          onChange={(patch) => void effects.updateEffects(patch)}
          onReset={() => void effects.resetEffects()}
          value={effects}
        />
      </div>

      <div
        className={
          highlightedId === 'setting-effects-glassMaterials'
            ? 'rounded-lg ring-2 ring-(--dt-focus-ring)'
            : undefined
        }
        id="setting-effects-glassMaterials"
      >
        <MaterialSettingsSection
          onChange={(patch) => void effects.updateEffects(patch)}
          onReset={() => void effects.resetEffects()}
          value={effects}
        />
      </div>
    </div>
  );
}

export function AccessibilitySettingsPanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation('settingsCenter');
  const accessibility = useSettingsStore((s) => s.accessibility);
  const updateAccessibility = useSettingsStore((s) => s.updateAccessibility);
  const resetCategory = useSettingsStore((s) => s.resetCategory);

  const systemHighContrast = useThemeStore((s) => s.systemHighContrast);
  const forcedColors = useThemeStore((s) => s.forcedColors);
  const systemReducedMotion = useThemeStore((s) => s.systemReducedMotion);

  return (
    <div className="space-y-(--dt-space-section)">
      <Alert variant={forcedColors || systemHighContrast ? 'warning' : 'info'}>
        <ShieldAlert aria-hidden="true" />
        <AlertTitle>{t('accessibility.osPriorityTitle')}</AlertTitle>
        <AlertDescription>{t('accessibility.osPriorityDesc')}</AlertDescription>
      </Alert>

      <SettingSection
        description={t('categoryDescriptions.accessibility')}
        onResetSection={() => void resetCategory('accessibility')}
        resetLabel={t('common.resetCategory')}
        title={t('sections.accessibilityControls')}
      >
        <SettingRow
          description={t('accessibility.osFlagsDesc')}
          title={t('accessibility.osFlagsTitle')}
        >
          <div className="flex flex-wrap gap-1.5">
            <Badge size="sm" variant={forcedColors ? 'warning' : 'outline'}>
              forced-colors: {forcedColors ? 'ON' : 'OFF'}
            </Badge>
            <Badge size="sm" variant={systemHighContrast ? 'warning' : 'outline'}>
              prefers-contrast: {systemHighContrast ? 'MORE' : 'NORMAL'}
            </Badge>
            <Badge size="sm" variant={systemReducedMotion ? 'info' : 'outline'}>
              prefers-reduced-motion: {systemReducedMotion ? 'REDUCE' : 'NONE'}
            </Badge>
          </div>
        </SettingRow>

        <SettingRow
          description={t('items.accessibility.contrast.desc')}
          highlighted={highlightedId === 'setting-accessibility-contrast'}
          id="setting-accessibility-contrast"
          modified={
            accessibility.contrastPreference !== DEFAULT_ACCESSIBILITY_PREFS.contrastPreference
          }
          onReset={() =>
            void updateAccessibility({
              contrastPreference: DEFAULT_ACCESSIBILITY_PREFS.contrastPreference,
            })
          }
          title={t('items.accessibility.contrast.title')}
        >
          <Select
            onValueChange={(v) => {
              if (v)
                void updateAccessibility({
                  contrastPreference: v as 'system' | 'normal' | 'high',
                });
            }}
            value={accessibility.contrastPreference}
          >
            <SelectTrigger className="w-44" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="system">{t('accessibility.contrastModes.system')}</SelectItem>
              <SelectItem value="normal">{t('accessibility.contrastModes.normal')}</SelectItem>
              <SelectItem value="high">{t('accessibility.contrastModes.high')}</SelectItem>
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('accessibility.reducedMotionDesc')}
          modified={
            accessibility.reducedMotionPreference !==
            DEFAULT_ACCESSIBILITY_PREFS.reducedMotionPreference
          }
          onReset={() =>
            void updateAccessibility({
              reducedMotionPreference: DEFAULT_ACCESSIBILITY_PREFS.reducedMotionPreference,
            })
          }
          title={t('accessibility.reducedMotionTitle')}
        >
          <Select
            onValueChange={(v) => {
              if (v)
                void updateAccessibility({
                  reducedMotionPreference: v as 'system' | 'reduce' | 'no-preference',
                });
            }}
            value={accessibility.reducedMotionPreference}
          >
            <SelectTrigger className="w-44" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="system">{t('accessibility.motionModes.system')}</SelectItem>
              <SelectItem value="reduce">{t('accessibility.motionModes.reduce')}</SelectItem>
              <SelectItem value="no-preference">
                {t('accessibility.motionModes.noPreference')}
              </SelectItem>
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('items.accessibility.enhancedFocusRing.desc')}
          highlighted={highlightedId === 'setting-accessibility-enhancedFocusRing'}
          id="setting-accessibility-enhancedFocusRing"
          modified={
            accessibility.enhancedFocusRing !== DEFAULT_ACCESSIBILITY_PREFS.enhancedFocusRing
          }
          onReset={() =>
            void updateAccessibility({
              enhancedFocusRing: DEFAULT_ACCESSIBILITY_PREFS.enhancedFocusRing,
            })
          }
          title={t('items.accessibility.enhancedFocusRing.title')}
        >
          <Switch
            checked={accessibility.enhancedFocusRing}
            onCheckedChange={(v) => void updateAccessibility({ enhancedFocusRing: v })}
          />
        </SettingRow>
      </SettingSection>
    </div>
  );
}
