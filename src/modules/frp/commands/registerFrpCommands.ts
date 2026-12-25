import type { NavigateFunction } from 'react-router';
import { commandRegistry, type CommandDescriptor } from '@/shared/commands';
import { useFrpStore } from '../stores/useFrpStore';

export function buildFrpCommands(navigate: NavigateFunction): readonly CommandDescriptor[] {
  return [
    {
      id: 'frp.open',
      titleKey: 'frp:commands.open.title',
      descriptionKey: 'frp:commands.open.desc',
      category: 'module',
      moduleId: 'frp',
      implemented: true,
      keywords: ['frp', 'frpc', 'tunnel', 'proxy', 'nat'],
      execute: () => navigate('/frp'),
    },
    {
      id: 'frp.createProfile',
      titleKey: 'frp:commands.createProfile.title',
      descriptionKey: 'frp:commands.createProfile.desc',
      category: 'module',
      moduleId: 'frp',
      implemented: true,
      keywords: ['frp', 'wizard', 'profile', 'create'],
      execute: () => {
        useFrpStore.getState().setWizardOpen(true);
        navigate('/frp?tab=overview&action=wizard');
      },
    },
    {
      id: 'frp.openLogs',
      titleKey: 'frp:commands.openLogs.title',
      descriptionKey: 'frp:commands.openLogs.desc',
      category: 'module',
      moduleId: 'frp',
      implemented: true,
      keywords: ['frp', 'logs', 'diagnostics'],
      execute: () => {
        useFrpStore.getState().openConsole('logs');
        navigate('/frp?tab=logs');
      },
    },
    {
      id: 'frp.downloadVersion',
      titleKey: 'frp:commands.downloadVersion.title',
      descriptionKey: 'frp:commands.downloadVersion.desc',
      category: 'module',
      moduleId: 'frp',
      implemented: true,
      keywords: ['frp', 'download', 'frpc', 'version'],
      execute: () => {
        useFrpStore.getState().setActiveTab('versions');
        navigate('/frp?tab=versions');
      },
    },
    {
      id: 'frp.validateConfig',
      titleKey: 'frp:commands.validateConfig.title',
      descriptionKey: 'frp:commands.validateConfig.desc',
      category: 'module',
      moduleId: 'frp',
      implemented: true,
      keywords: ['frp', 'verify', 'config', 'toml'],
      execute: () => {
        useFrpStore.getState().setActiveTab('editor');
        navigate('/frp?tab=editor');
      },
    },
    {
      id: 'frp.startProfile',
      titleKey: 'frp:commands.startSelected.title',
      descriptionKey: 'frp:commands.startSelected.desc',
      category: 'module',
      moduleId: 'frp',
      implemented: true,
      keywords: ['frp', 'start', 'profile'],
      execute: async () => {
        const s = useFrpStore.getState();
        const pid = s.selectedProfileId ?? s.profiles[0]?.id;
        if (pid) {
          await s.startProfile(pid);
        }
      },
    },
    {
      id: 'frp.stopProfile',
      titleKey: 'frp:commands.stopSelected.title',
      descriptionKey: 'frp:commands.stopSelected.desc',
      category: 'module',
      moduleId: 'frp',
      implemented: true,
      keywords: ['frp', 'stop', 'profile'],
      execute: async () => {
        const s = useFrpStore.getState();
        const pid = s.selectedProfileId ?? s.profiles[0]?.id;
        if (pid) {
          await s.stopProfile(pid);
        }
      },
    },
    {
      id: 'frp.diagnoseProfile',
      titleKey: 'frp:commands.diagnose.title',
      descriptionKey: 'frp:commands.diagnose.desc',
      category: 'module',
      moduleId: 'frp',
      implemented: true,
      keywords: ['frp', 'diagnose', 'network', 'test'],
      execute: async () => {
        const s = useFrpStore.getState();
        const pid = s.selectedProfileId ?? s.profiles[0]?.id;
        s.openConsole('diagnostics');
        navigate('/frp?tab=logs');
        if (pid) {
          await s.runDiagnostics(pid);
        }
      },
    },
  ];
}

export function registerFrpCommands(navigate: NavigateFunction): () => void {
  const cmds = buildFrpCommands(navigate);
  return commandRegistry.registerMany(cmds);
}
