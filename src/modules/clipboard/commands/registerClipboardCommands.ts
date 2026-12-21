import type { NavigateFunction } from 'react-router';
import { commandRegistry, type CommandDescriptor } from '@/shared/commands';
import { invokeWindowOpen, isTauriRuntime } from '@/shared/ipc';
import { useClipboardStore } from '../stores/useClipboardStore';

export async function openQuickPasteOverlayWindow(navigate?: NavigateFunction): Promise<void> {
  if (!isTauriRuntime()) {
    navigate?.('/quick-paste');
    return;
  }
  await invokeWindowOpen({
    kind: 'clipboard',
    route: '/quick-paste',
    label: 'clipboard',
    title: 'Quick Paste',
    width: 780,
    height: 490,
    alwaysOnTop: true,
    decorations: false,
    nativeBackdrop: 'none',
  });
}

export function buildClipboardCommands(navigate: NavigateFunction): readonly CommandDescriptor[] {
  return [
    {
      id: 'clipboard.open',
      titleKey: 'clipboard:moduleTitle',
      descriptionKey: 'navigation:descriptions.clipboard',
      category: 'module',
      moduleId: 'clipboard',
      implemented: true,
      keywords: ['clipboard', 'history', 'paste', 'snippets'],
      execute: () => navigate('/clipboard'),
    },
    {
      id: 'clipboard.openOverlay',
      titleKey: 'desktopIntegration:commands.items.clipboardOverlay.title',
      descriptionKey: 'desktopIntegration:commands.items.clipboardOverlay.description',
      category: 'module',
      moduleId: 'clipboard',
      implemented: true,
      keywords: ['clipboard', 'quick paste', 'overlay', 'history'],
      execute: () => {
        void openQuickPasteOverlayWindow(navigate);
      },
    },
    {
      id: 'clipboard.togglePrivacy',
      titleKey: 'clipboard:actions.privacyPause15',
      descriptionKey: 'clipboard:settings.sectionDesc',
      category: 'module',
      moduleId: 'clipboard',
      implemented: true,
      keywords: ['clipboard', 'privacy', 'pause'],
      execute: () => {
        const st = useClipboardStore.getState();
        const isPaused =
          st.status.monitorState === 'paused' || Boolean(st.status.privacyModeUntilMs);
        void st.setPaused(!isPaused, isPaused ? undefined : 15);
      },
    },
    {
      id: 'clipboard.openSnippets',
      titleKey: 'clipboard:scopes.snippets',
      descriptionKey: 'clipboard:snippets.title',
      category: 'module',
      moduleId: 'clipboard',
      implemented: true,
      keywords: ['clipboard', 'snippets', 'template'],
      execute: () => {
        useClipboardStore.getState().setActiveSection('snippets');
        navigate('/clipboard?section=snippets');
      },
    },
    {
      id: 'clipboard.openStats',
      titleKey: 'clipboard:scopes.stats',
      descriptionKey: 'clipboard:stats.title',
      category: 'module',
      moduleId: 'clipboard',
      implemented: true,
      keywords: ['clipboard', 'stats', 'analytics'],
      execute: () => {
        useClipboardStore.getState().setActiveSection('stats');
        navigate('/clipboard?section=stats');
      },
    },
  ];
}

export function registerClipboardCommands(navigate: NavigateFunction): () => void {
  return commandRegistry.registerMany(buildClipboardCommands(navigate));
}
