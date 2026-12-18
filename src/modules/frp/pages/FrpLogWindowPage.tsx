import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { LogStream } from '@/components/logs';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import { UtilityWindowLayout } from '@/layouts/utility-window/UtilityWindowLayout';
import { useFrpStore } from '../stores/useFrpStore';

export function FrpLogWindowPage(): ReactElement {
  const { t } = useTranslation('frp');
  const profiles = useFrpStore((s) => s.profiles);
  const logs = useFrpStore((s) => s.logs);
  const refreshWorkspace = useFrpStore((s) => s.refreshWorkspace);
  const startEventBridge = useFrpStore((s) => s.startEventBridge);
  const refreshLogs = useFrpStore((s) => s.refreshLogs);
  const clearLogs = useFrpStore((s) => s.clearLogs);
  const exportLogs = useFrpStore((s) => s.exportLogs);

  const [profileFilter, setProfileFilter] = useState<string>('all');

  useEffect(() => {
    void refreshWorkspace();
    void refreshLogs(undefined);
    let dispose: (() => void) | undefined;
    void startEventBridge().then((fn) => {
      dispose = fn;
    });
    return () => {
      dispose?.();
    };
  }, [refreshWorkspace, refreshLogs, startEventBridge]);

  const items = useMemo(
    () =>
      logs
        .filter((l) => profileFilter === 'all' || l.profileId === profileFilter)
        .map((l) => ({
          id: l.seq,
          tsMs: l.tsMs,
          level: l.level,
          source: l.source,
          tag: l.proxyName ?? l.profileId,
          message: l.message,
          hintLabel: l.diagnosticHintId
            ? translateDynamicKey(`frp:rules.${l.diagnosticHintId}.short`, {
                defaultValue: l.diagnosticHintId,
              })
            : null,
        })),
    [logs, profileFilter],
  );

  return (
    <UtilityWindowLayout title={t('logs.popoutWindowTitle')}>
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <Select value={profileFilter} onValueChange={(v) => setProfileFilter(v ?? 'all')}>
            <SelectTrigger className="w-60">
              <SelectValue>
                {profileFilter === 'all'
                  ? t('logs.allProfiles')
                  : (profiles.find((p) => p.id === profileFilter)?.name ?? profileFilter)}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="all">{t('logs.allProfiles')}</SelectItem>
              {profiles.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <span className="text-xs text-[var(--dt-text-muted)]">
            {t('logs.redactionGuaranteed')}
          </span>
        </div>

        <LogStream
          entries={items}
          height={490}
          emptyTitle={t('logs.emptyTitle')}
          emptyDescription={t('logs.emptyDesc')}
          onRefresh={() => void refreshLogs(profileFilter === 'all' ? undefined : profileFilter)}
          onClear={() => void clearLogs(profileFilter === 'all' ? undefined : profileFilter)}
          onExport={async () => {
            const p = await exportLogs(profileFilter === 'all' ? undefined : profileFilter);
            if (p) {
              toastManager.add({ title: t('logs.exportedToast'), description: p, type: 'success' });
            }
          }}
        />
      </div>
    </UtilityWindowLayout>
  );
}
