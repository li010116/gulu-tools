import { AlertTriangle, CheckCircle2, PinOff, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { findModuleById, MODULE_NAVIGATION_ITEMS } from '@/app/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { translateDynamicKey } from '@/i18n';
import { isTauriRuntime, type CloseBehaviorMode, type NativeWindowBackdrop } from '@/shared/ipc';
import {
  DEFAULT_GENERAL_PREFS,
  useLayoutStore,
  useLifecycleStore,
  useSettingsStore,
  useWindowStore,
} from '@/stores';
import { SettingRow, SettingSection } from '../components/SettingControlPrimitives';

const BACKDROP_OPTIONS = ['none', 'mica', 'mica-alt', 'acrylic'] as const;

export function GeneralSettingsPanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation(['settingsCenter', 'navigation', 'common']);
  const navigate = useNavigate();
  const general = useSettingsStore((s) => s.general);
  const updateGeneral = useSettingsStore((s) => s.updateGeneral);
  const resetCategory = useSettingsStore((s) => s.resetCategory);

  const pinnedModuleIds = useLayoutStore((s) => s.pinnedModuleIds);
  const recentModuleIds = useLayoutStore((s) => s.recentModuleIds);
  const togglePinnedModule = useLayoutStore((s) => s.togglePinnedModule);
  const clearRecentModules = useLayoutStore((s) => s.clearRecentModules);

  const autostartStatus = useLifecycleStore((s) => s.autostartStatus);
  const trayStatus = useLifecycleStore((s) => s.trayStatus);
  const lifecycleStatus = useLifecycleStore((s) => s.lifecycleStatus);
  const lifecycleBusy = useLifecycleStore((s) => s.busy);

  const [confirmClearRecent, setConfirmClearRecent] = useState(false);

  useEffect(() => {
    void useLifecycleStore.getState().refreshDesktopIntegration();
  }, []);

  const startRouteOptions = MODULE_NAVIGATION_ITEMS.filter(
    (item) => item.id === 'overview' || item.isBusinessModule,
  );

  return (
    <div className="space-y-(--dt-space-section)">
      <SettingSection
        description={t('settingsCenter:categoryDescriptions.general')}
        onResetSection={() => void resetCategory('general')}
        resetLabel={t('settingsCenter:common.resetCategory')}
        title={t('settingsCenter:sections.generalStartup')}
      >
        <SettingRow
          description={t('settingsCenter:items.general.defaultStartRoute.desc')}
          highlighted={highlightedId === 'setting-general-defaultStartRoute'}
          id="setting-general-defaultStartRoute"
          modified={general.defaultStartRoute !== DEFAULT_GENERAL_PREFS.defaultStartRoute}
          onReset={() =>
            void updateGeneral({ defaultStartRoute: DEFAULT_GENERAL_PREFS.defaultStartRoute })
          }
          title={t('settingsCenter:items.general.defaultStartRoute.title')}
        >
          <Select
            onValueChange={(val) => {
              if (val) void updateGeneral({ defaultStartRoute: String(val) });
            }}
            value={general.defaultStartRoute}
          >
            <SelectTrigger className="w-52" size="sm">
              <SelectValue>
                {(() => {
                  const activeOpt = startRouteOptions.find(
                    (opt) => opt.path === general.defaultStartRoute,
                  );
                  return activeOpt
                    ? translateDynamicKey(activeOpt.labelKey)
                    : general.defaultStartRoute;
                })()}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {startRouteOptions.map((item) => (
                <SelectItem key={item.path} value={item.path}>
                  {translateDynamicKey(item.labelKey)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.general.restoreLastWorkspace.desc')}
          highlighted={highlightedId === 'setting-general-restoreLastWorkspace'}
          id="setting-general-restoreLastWorkspace"
          modified={general.restoreLastWorkspace !== DEFAULT_GENERAL_PREFS.restoreLastWorkspace}
          onReset={() =>
            void updateGeneral({
              restoreLastWorkspace: DEFAULT_GENERAL_PREFS.restoreLastWorkspace,
            })
          }
          title={t('settingsCenter:items.general.restoreLastWorkspace.title')}
        >
          <Switch
            checked={general.restoreLastWorkspace}
            onCheckedChange={(v) => void updateGeneral({ restoreLastWorkspace: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.general.recordRecentModules.desc')}
          highlighted={highlightedId === 'setting-general-recordRecentModules'}
          id="setting-general-recordRecentModules"
          modified={general.recordRecentModules !== DEFAULT_GENERAL_PREFS.recordRecentModules}
          onReset={() =>
            void updateGeneral({
              recordRecentModules: DEFAULT_GENERAL_PREFS.recordRecentModules,
            })
          }
          title={t('settingsCenter:items.general.recordRecentModules.title')}
        >
          <Switch
            checked={general.recordRecentModules}
            onCheckedChange={(v) => void updateGeneral({ recordRecentModules: v })}
          />
        </SettingRow>

        <SettingRow
          applyMode="restart"
          description={t('settingsCenter:items.general.restoreWindowBounds.desc')}
          highlighted={highlightedId === 'setting-general-restoreWindowBounds'}
          id="setting-general-restoreWindowBounds"
          modified={general.restoreWindowBounds !== DEFAULT_GENERAL_PREFS.restoreWindowBounds}
          onReset={() =>
            void updateGeneral({
              restoreWindowBounds: DEFAULT_GENERAL_PREFS.restoreWindowBounds,
            })
          }
          title={t('settingsCenter:items.general.restoreWindowBounds.title')}
        >
          <Switch
            checked={general.restoreWindowBounds}
            onCheckedChange={(v) => void updateGeneral({ restoreWindowBounds: v })}
          />
        </SettingRow>

        <SettingRow
          applyMode="restart"
          description={t('settingsCenter:items.general.restoreWindowMaximized.desc')}
          highlighted={highlightedId === 'setting-general-restoreWindowMaximized'}
          id="setting-general-restoreWindowMaximized"
          modified={general.restoreWindowMaximized !== DEFAULT_GENERAL_PREFS.restoreWindowMaximized}
          onReset={() =>
            void updateGeneral({
              restoreWindowMaximized: DEFAULT_GENERAL_PREFS.restoreWindowMaximized,
            })
          }
          title={t('settingsCenter:items.general.restoreWindowMaximized.title')}
        >
          <Switch
            checked={general.restoreWindowMaximized}
            onCheckedChange={(v) => void updateGeneral({ restoreWindowMaximized: v })}
          />
        </SettingRow>
      </SettingSection>

      <SettingSection
        description={t('settingsCenter:sections.generalHistoryDesc')}
        title={t('settingsCenter:sections.generalHistory')}
      >
        <SettingRow
          description={t('settingsCenter:general.pinnedSummary', { count: pinnedModuleIds.length })}
          title={t('settingsCenter:general.pinnedToolsTitle')}
        >
          <div className="flex flex-wrap justify-end gap-1.5">
            {pinnedModuleIds.length === 0 ? (
              <Badge variant="outline">{t('settingsCenter:general.emptyList')}</Badge>
            ) : (
              pinnedModuleIds.map((id) => {
                const mod = findModuleById(id);
                if (!mod) return null;
                return (
                  <Button
                    key={id}
                    onClick={() => togglePinnedModule(id)}
                    size="xs"
                    variant="secondary"
                  >
                    <span>{translateDynamicKey(mod.labelKey)}</span>
                    <PinOff className="size-3" />
                  </Button>
                );
              })
            )}
          </div>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:general.recentSummary', { count: recentModuleIds.length })}
          title={t('settingsCenter:general.recentHistoryTitle')}
        >
          <div className="flex items-center gap-2">
            <Button
              disabled={recentModuleIds.length === 0}
              onClick={() => setConfirmClearRecent(true)}
              size="xs"
              variant="outline"
            >
              <Trash2 className="size-3.5" />
              {t('settingsCenter:general.clearRecent')}
            </Button>
            <Button onClick={() => navigate('/overview')} size="xs" variant="ghost">
              {t('navigation:routes.overview')}
            </Button>
          </div>
        </SettingRow>
      </SettingSection>

      <SettingSection
        description={t('settingsCenter:general.startup.sectionDesc')}
        title={t('settingsCenter:general.startup.sectionTitle')}
      >
        <SettingRow
          description={t('settingsCenter:general.startup.launchOnBoot.desc')}
          highlighted={highlightedId === 'setting-general-launchOnBoot'}
          id="setting-general-launchOnBoot"
          modified={general.launchOnBoot !== DEFAULT_GENERAL_PREFS.launchOnBoot}
          title={t('settingsCenter:general.startup.launchOnBoot.title')}
          onReset={() => void useLifecycleStore.getState().setAutostartEnabled(false)}
        >
          <div className="flex flex-wrap items-center gap-2">
            {autostartStatus.mismatch ? (
              <>
                <Badge size="sm" variant="warning">
                  <AlertTriangle aria-hidden="true" className="size-3" />
                  {t('settingsCenter:general.startup.autostartMismatch')}
                </Badge>
                <Button
                  disabled={lifecycleBusy}
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    void useLifecycleStore
                      .getState()
                      .setAutostartEnabled(autostartStatus.userPreference)
                  }
                >
                  {t('settingsCenter:general.startup.repairAutostart')}
                </Button>
              </>
            ) : null}
            <Switch
              checked={
                isTauriRuntime() && autostartStatus.supported
                  ? autostartStatus.osEnabled
                  : general.launchOnBoot
              }
              disabled={lifecycleBusy}
              onCheckedChange={(checked) =>
                void useLifecycleStore.getState().setAutostartEnabled(checked)
              }
            />
          </div>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:general.startup.startMinimized.desc')}
          modified={general.startMinimized !== DEFAULT_GENERAL_PREFS.startMinimized}
          title={t('settingsCenter:general.startup.startMinimized.title')}
          onReset={() =>
            void updateGeneral({ startMinimized: DEFAULT_GENERAL_PREFS.startMinimized })
          }
        >
          <Switch
            checked={general.startMinimized}
            onCheckedChange={(checked) => void updateGeneral({ startMinimized: checked })}
          />
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:general.startup.startInTray.desc')}
          modified={general.startInTray !== DEFAULT_GENERAL_PREFS.startInTray}
          title={t('settingsCenter:general.startup.startInTray.title')}
          onReset={() => void updateGeneral({ startInTray: DEFAULT_GENERAL_PREFS.startInTray })}
        >
          <Switch
            checked={general.startInTray}
            disabled={!general.trayEnabled}
            onCheckedChange={(checked) => void updateGeneral({ startInTray: checked })}
          />
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:general.startup.trayEnabled.desc')}
          highlighted={highlightedId === 'setting-general-trayEnabled'}
          id="setting-general-trayEnabled"
          modified={general.trayEnabled !== DEFAULT_GENERAL_PREFS.trayEnabled}
          title={t('settingsCenter:general.startup.trayEnabled.title')}
          onReset={() =>
            void useLifecycleStore.getState().setTrayEnabled(DEFAULT_GENERAL_PREFS.trayEnabled)
          }
        >
          <div className="flex items-center gap-2">
            {isTauriRuntime() ? (
              <Badge size="sm" variant={trayStatus.active ? 'success' : 'secondary'}>
                {trayStatus.active
                  ? t('settingsCenter:general.startup.trayActive')
                  : t('settingsCenter:general.startup.trayInactive')}
              </Badge>
            ) : null}
            <Switch
              checked={general.trayEnabled}
              disabled={lifecycleBusy}
              onCheckedChange={(checked) =>
                void useLifecycleStore.getState().setTrayEnabled(checked)
              }
            />
          </div>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:general.startup.closeBehavior.desc')}
          highlighted={highlightedId === 'setting-general-closeBehavior'}
          id="setting-general-closeBehavior"
          modified={general.closeBehavior !== DEFAULT_GENERAL_PREFS.closeBehavior}
          title={t('settingsCenter:general.startup.closeBehavior.title')}
          onReset={() => void updateGeneral({ closeBehavior: DEFAULT_GENERAL_PREFS.closeBehavior })}
        >
          <Select
            value={general.closeBehavior}
            onValueChange={(val) => {
              if (val) void updateGeneral({ closeBehavior: val as CloseBehaviorMode });
            }}
          >
            <SelectTrigger className="w-52" size="sm">
              <SelectValue>
                {general.closeBehavior === 'minimize-to-tray'
                  ? t('settingsCenter:general.startup.closeModes.minimizeToTray')
                  : general.closeBehavior === 'exit'
                    ? t('settingsCenter:general.startup.closeModes.exit')
                    : t('settingsCenter:general.startup.closeModes.ask')}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="ask">
                {t('settingsCenter:general.startup.closeModes.ask')}
              </SelectItem>
              <SelectItem disabled={!general.trayEnabled} value="minimize-to-tray">
                {t('settingsCenter:general.startup.closeModes.minimizeToTray')}
              </SelectItem>
              <SelectItem value="exit">
                {t('settingsCenter:general.startup.closeModes.exit')}
              </SelectItem>
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:general.startup.singleInstance.desc')}
          title={t('settingsCenter:general.startup.singleInstance.title')}
        >
          <Badge size="sm" variant={lifecycleStatus.singleInstanceActive ? 'success' : 'outline'}>
            {lifecycleStatus.singleInstanceActive ? (
              <CheckCircle2 aria-hidden="true" className="size-3" />
            ) : null}
            {lifecycleStatus.singleInstanceActive
              ? t('settingsCenter:general.startup.singleInstanceActive')
              : t('settingsCenter:general.startup.singleInstanceDesktopOnly')}
          </Badge>
        </SettingRow>
      </SettingSection>

      <DangerDialog
        confirmLabel={t('settingsCenter:general.clearRecent')}
        description={t('settingsCenter:general.clearRecentConfirmDesc')}
        onConfirm={() => {
          clearRecentModules();
          void updateGeneral({ lastVisitedRoute: null });
        }}
        onOpenChange={setConfirmClearRecent}
        open={confirmClearRecent}
        title={t('settingsCenter:general.clearRecentConfirmTitle')}
      />
    </div>
  );
}

export function WindowWorkspaceSettingsPanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation(['settingsCenter', 'navigation']);
  const currentWindow = useWindowStore((s) => s.currentWindow);
  const nativeSupport = useWindowStore((s) => s.nativeMaterialSupport);
  const setAlwaysOnTop = useWindowStore((s) => s.setAlwaysOnTop);
  const setNativeMaterial = useWindowStore((s) => s.setNativeMaterial);

  const sidebarExpanded = useLayoutStore((s) => s.sidebarExpanded);
  const inspectorOpen = useLayoutStore((s) => s.inspectorOpen);
  const bottomPanelOpen = useLayoutStore((s) => s.bottomPanelOpen);
  const updateLayout = useLayoutStore((s) => s.updateLayout);
  const resetLayout = useLayoutStore((s) => s.resetLayout);
  const resetCategory = useSettingsStore((s) => s.resetCategory);

  const desktopRuntime = isTauriRuntime();

  const isBackdropSupported = (backdrop: NativeWindowBackdrop): boolean => {
    if (backdrop === 'none') return true;
    if (backdrop === 'mica') return nativeSupport.micaSupported;
    if (backdrop === 'mica-alt') return nativeSupport.micaAltSupported;
    if (backdrop === 'blur') return nativeSupport.blurSupported;
    return nativeSupport.acrylicSupported;
  };

  return (
    <div className="space-y-(--dt-space-section)">
      <SettingSection
        description={t('settingsCenter:categoryDescriptions.window')}
        onResetSection={() => {
          void resetLayout();
          void resetCategory('window');
        }}
        resetLabel={t('settingsCenter:common.resetCategory')}
        title={t('settingsCenter:sections.windowBehavior')}
      >
        <SettingRow
          description={t('settingsCenter:items.window.alwaysOnTop.desc')}
          highlighted={highlightedId === 'setting-window-alwaysOnTop'}
          id="setting-window-alwaysOnTop"
          modified={currentWindow.alwaysOnTop}
          onReset={() => void setAlwaysOnTop(false)}
          title={t('settingsCenter:items.window.alwaysOnTop.title')}
        >
          <Switch
            checked={currentWindow.alwaysOnTop}
            onCheckedChange={(v) => void setAlwaysOnTop(v)}
          />
        </SettingRow>

        <SettingRow
          availability={desktopRuntime ? 'available' : 'unsupported-os'}
          dependencyReason={
            !desktopRuntime ? t('settingsCenter:window.desktopOnlyMaterial') : undefined
          }
          description={t('settingsCenter:items.window.nativeBackdrop.desc')}
          highlighted={highlightedId === 'setting-window-nativeBackdrop'}
          id="setting-window-nativeBackdrop"
          modified={nativeSupport.activeBackdrop !== 'none'}
          onReset={() => void setNativeMaterial('none')}
          title={t('settingsCenter:items.window.nativeBackdrop.title')}
        >
          <Select
            disabled={!desktopRuntime}
            onValueChange={(val) => {
              if (val) void setNativeMaterial(val as NativeWindowBackdrop);
            }}
            value={nativeSupport.activeBackdrop}
          >
            <SelectTrigger className="w-48" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {BACKDROP_OPTIONS.map((opt) => (
                <SelectItem
                  disabled={desktopRuntime && !isBackdropSupported(opt)}
                  key={opt}
                  value={opt}
                >
                  {t(`navigation:windowPreview.backdrops.${opt}`)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:items.window.sidebarExpanded.desc')}
          highlighted={highlightedId === 'setting-window-sidebarExpanded'}
          id="setting-window-sidebarExpanded"
          modified={!sidebarExpanded}
          onReset={() => void updateLayout({ sidebarExpanded: true })}
          title={t('settingsCenter:items.window.sidebarExpanded.title')}
        >
          <Switch
            checked={sidebarExpanded}
            onCheckedChange={(v) => void updateLayout({ sidebarExpanded: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:window.inspectorDefaultDesc')}
          modified={inspectorOpen}
          onReset={() => void updateLayout({ inspectorOpen: false })}
          title={t('settingsCenter:window.inspectorDefaultTitle')}
        >
          <Switch
            checked={inspectorOpen}
            onCheckedChange={(v) => void updateLayout({ inspectorOpen: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:window.bottomPanelDefaultDesc')}
          modified={bottomPanelOpen}
          onReset={() => void updateLayout({ bottomPanelOpen: false })}
          title={t('settingsCenter:window.bottomPanelDefaultTitle')}
        >
          <Switch
            checked={bottomPanelOpen}
            onCheckedChange={(v) => void updateLayout({ bottomPanelOpen: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('settingsCenter:window.resetLayoutDesc')}
          title={t('navigation:workbench.resetLayout')}
        >
          <Button onClick={() => void resetLayout()} size="sm" variant="outline">
            <RotateCcw className="size-3.5" />
            {t('navigation:workbench.resetLayout')}
          </Button>
        </SettingRow>
      </SettingSection>
    </div>
  );
}
