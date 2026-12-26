export type ShortcutScope = 'global' | 'application' | 'context';

export type ShortcutContextScope =
  'global' | 'app' | 'workspace' | 'editor' | 'table' | 'clipboard' | 'capture' | 'launcher';

export interface ShortcutDescriptor {
  readonly id: string;
  readonly commandId: string;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly scope: ShortcutScope;
  readonly contextScope?: ShortcutContextScope;
  readonly moduleId: string;
  readonly defaultAccelerator?: string;
  readonly defaultEnabled: boolean;
  readonly editable: boolean;
  readonly implemented: boolean;
  readonly reservedForTask?: string;
}

export const DEFAULT_SHORTCUT_CATALOG: readonly ShortcutDescriptor[] = [
  {
    id: 'global.showMainWindow',
    commandId: 'app.showMainWindow',
    titleKey: 'desktopIntegration:shortcuts.items.showMainWindow.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.showMainWindow.description',
    scope: 'global',
    moduleId: 'app',
    defaultAccelerator: 'Ctrl+Alt+M',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'global.openCommandPalette',
    commandId: 'app.openCommandPalette',
    titleKey: 'desktopIntegration:shortcuts.items.globalPalette.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.globalPalette.description',
    scope: 'global',
    moduleId: 'app',
    defaultAccelerator: 'Ctrl+Alt+P',
    defaultEnabled: false,
    editable: true,
    implemented: true,
  },
  {
    id: 'global.launcher',
    commandId: 'launcher.openOverlay',
    titleKey: 'desktopIntegration:shortcuts.items.launcher.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.launcher.description',
    scope: 'global',
    moduleId: 'launcher',
    defaultAccelerator: 'Alt+Space',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'global.clipboard',
    commandId: 'clipboard.openOverlay',
    titleKey: 'desktopIntegration:shortcuts.items.clipboard.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.clipboard.description',
    scope: 'global',
    moduleId: 'clipboard',
    defaultAccelerator: 'Ctrl+Alt+V',
    defaultEnabled: false,
    editable: true,
    implemented: true,
  },
  {
    id: 'global.captureRegion',
    commandId: 'capture.region',
    titleKey: 'desktopIntegration:shortcuts.items.captureRegion.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.captureRegion.description',
    scope: 'global',
    moduleId: 'capture',
    defaultAccelerator: 'Ctrl+Alt+A',
    defaultEnabled: false,
    editable: true,
    implemented: false,
    reservedForTask: 'TASK-021',
  },
  {
    id: 'global.captureScreen',
    commandId: 'capture.screen',
    titleKey: 'desktopIntegration:shortcuts.items.captureScreen.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.captureScreen.description',
    scope: 'global',
    moduleId: 'capture',
    defaultAccelerator: 'Ctrl+Alt+S',
    defaultEnabled: false,
    editable: true,
    implemented: false,
    reservedForTask: 'TASK-021',
  },
  {
    id: 'global.recordStart',
    commandId: 'capture.recordStart',
    titleKey: 'desktopIntegration:shortcuts.items.recordStart.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.recordStart.description',
    scope: 'global',
    moduleId: 'capture',
    defaultAccelerator: 'Ctrl+Alt+R',
    defaultEnabled: false,
    editable: true,
    implemented: false,
    reservedForTask: 'TASK-021',
  },
  {
    id: 'global.recordStop',
    commandId: 'capture.recordStop',
    titleKey: 'desktopIntegration:shortcuts.items.recordStop.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.recordStop.description',
    scope: 'global',
    moduleId: 'capture',
    defaultAccelerator: 'Ctrl+Alt+Shift+R',
    defaultEnabled: false,
    editable: true,
    implemented: false,
    reservedForTask: 'TASK-021',
  },
  {
    id: 'app.openSettings',
    commandId: 'app.openSettings',
    titleKey: 'desktopIntegration:shortcuts.items.openSettings.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.openSettings.description',
    scope: 'application',
    contextScope: 'app',
    moduleId: 'settings',
    defaultAccelerator: 'Ctrl+Comma',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'app.openCommandPalette',
    commandId: 'app.openCommandPalette',
    titleKey: 'desktopIntegration:shortcuts.items.commandPalette.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.commandPalette.description',
    scope: 'application',
    contextScope: 'app',
    moduleId: 'app',
    defaultAccelerator: 'Ctrl+Shift+P',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'app.quickSearch',
    commandId: 'app.openCommandPalette',
    titleKey: 'desktopIntegration:shortcuts.items.quickSearch.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.quickSearch.description',
    scope: 'application',
    contextScope: 'app',
    moduleId: 'app',
    defaultAccelerator: 'Ctrl+K',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'app.toggleSidebar',
    commandId: 'workspace.toggleSidebar',
    titleKey: 'desktopIntegration:shortcuts.items.toggleSidebar.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.toggleSidebar.description',
    scope: 'application',
    contextScope: 'workspace',
    moduleId: 'workspace',
    defaultAccelerator: 'Ctrl+B',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'app.toggleInspector',
    commandId: 'workspace.toggleInspector',
    titleKey: 'desktopIntegration:shortcuts.items.toggleInspector.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.toggleInspector.description',
    scope: 'application',
    contextScope: 'workspace',
    moduleId: 'workspace',
    defaultAccelerator: 'Ctrl+Alt+I',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'app.toggleBottomPanel',
    commandId: 'workspace.toggleBottomPanel',
    titleKey: 'desktopIntegration:shortcuts.items.toggleBottomPanel.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.toggleBottomPanel.description',
    scope: 'application',
    contextScope: 'workspace',
    moduleId: 'workspace',
    defaultAccelerator: 'Ctrl+J',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'app.toggleTheme',
    commandId: 'appearance.toggleTheme',
    titleKey: 'desktopIntegration:shortcuts.items.toggleTheme.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.toggleTheme.description',
    scope: 'application',
    contextScope: 'app',
    moduleId: 'appearance',
    defaultAccelerator: 'Ctrl+Shift+T',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'app.openNotifications',
    commandId: 'notifications.openCenter',
    titleKey: 'desktopIntegration:shortcuts.items.openNotifications.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.openNotifications.description',
    scope: 'application',
    contextScope: 'app',
    moduleId: 'notifications',
    defaultAccelerator: 'Ctrl+Shift+N',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'app.openTasks',
    commandId: 'tasks.openCenter',
    titleKey: 'desktopIntegration:shortcuts.items.openTasks.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.openTasks.description',
    scope: 'application',
    contextScope: 'app',
    moduleId: 'tasks',
    defaultAccelerator: 'Ctrl+Alt+T',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  {
    id: 'context.moduleSearch',
    commandId: 'module.focusSearch',
    titleKey: 'desktopIntegration:shortcuts.items.moduleSearch.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.moduleSearch.description',
    scope: 'context',
    contextScope: 'table',
    moduleId: 'process',
    defaultAccelerator: 'Ctrl+F',
    defaultEnabled: false,
    editable: true,
    implemented: false,
    reservedForTask: 'TASK-015',
  },
  {
    id: 'context.moduleRefresh',
    commandId: 'module.refreshActive',
    titleKey: 'desktopIntegration:shortcuts.items.moduleRefresh.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.moduleRefresh.description',
    scope: 'context',
    contextScope: 'workspace',
    moduleId: 'process',
    defaultAccelerator: 'Ctrl+R',
    defaultEnabled: false,
    editable: true,
    implemented: false,
    reservedForTask: 'TASK-015',
  },
  {
    id: 'context.closeTab',
    commandId: 'api.closeTab',
    titleKey: 'desktopIntegration:shortcuts.items.closeTab.title',
    descriptionKey: 'desktopIntegration:shortcuts.items.closeTab.description',
    scope: 'context',
    contextScope: 'workspace',
    moduleId: 'api',
    defaultAccelerator: 'Ctrl+W',
    defaultEnabled: true,
    editable: true,
    implemented: true,
  },
  ...(
    [
      ['send', 'Ctrl+Enter'],
      ['save', 'Ctrl+S'],
      ['newRequest', 'Ctrl+N'],
      ['restoreTab', 'Ctrl+Alt+W'],
      ['focusUrl', 'Ctrl+L'],
      ['searchResponse', 'Ctrl+F'],
      ['switchTab', 'Ctrl+Tab'],
      ['cancel', 'Escape'],
    ] as const
  ).map(([action, defaultAccelerator]): ShortcutDescriptor => ({
    id: `context.api.${action}`,
    commandId: `api.${action}`,
    titleKey: `api:${action}`,
    descriptionKey: 'navigation:descriptions.api',
    scope: 'context',
    contextScope: 'workspace',
    moduleId: 'api',
    defaultAccelerator,
    defaultEnabled: true,
    editable: true,
    implemented: true,
  })),
  ...(
    [
      ['actions', 'Ctrl+K'],
      ['settings', 'Ctrl+Comma'],
      ['op.copy', 'Ctrl+C'],
      ['op.reveal', 'Ctrl+Enter'],
    ] as const
  ).map(([action, defaultAccelerator]): ShortcutDescriptor => ({
    id: 'context.launcher.' + action,
    commandId: 'launcher.' + action,
    titleKey: 'launcher:' + action,
    descriptionKey: 'navigation:descriptions.launcher',
    scope: 'context',
    contextScope: 'launcher',
    moduleId: 'launcher',
    defaultAccelerator,
    defaultEnabled: true,
    editable: true,
    implemented: true,
  })),
];

const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Super'] as const;

const MODIFIER_ALIASES: Record<string, (typeof MODIFIER_ORDER)[number]> = {
  ctrl: 'Ctrl',
  control: 'Ctrl',
  commandorcontrol: 'Ctrl',
  cmdorctrl: 'Ctrl',
  alt: 'Alt',
  option: 'Alt',
  shift: 'Shift',
  super: 'Super',
  win: 'Super',
  meta: 'Super',
  cmd: 'Super',
  command: 'Super',
};

const KEY_ALIASES: Record<string, string> = {
  ' ': 'Space',
  space: 'Space',
  spacebar: 'Space',
  ',': 'Comma',
  comma: 'Comma',
  '.': 'Period',
  period: 'Period',
  '/': 'Slash',
  slash: 'Slash',
  '\\': 'Backslash',
  backslash: 'Backslash',
  ';': 'Semicolon',
  semicolon: 'Semicolon',
  "'": 'Quote',
  quote: 'Quote',
  '[': 'BracketLeft',
  bracketleft: 'BracketLeft',
  ']': 'BracketRight',
  bracketright: 'BracketRight',
  '-': 'Minus',
  minus: 'Minus',
  '=': 'Equal',
  equal: 'Equal',
  '`': 'Backquote',
  backquote: 'Backquote',
  arrowup: 'Up',
  up: 'Up',
  arrowdown: 'Down',
  down: 'Down',
  arrowleft: 'Left',
  left: 'Left',
  arrowright: 'Right',
  right: 'Right',
  esc: 'Escape',
  escape: 'Escape',
  ret: 'Enter',
  return: 'Enter',
  enter: 'Enter',
  tab: 'Tab',
  backspace: 'Backspace',
  del: 'Delete',
  delete: 'Delete',
  ins: 'Insert',
  insert: 'Insert',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  printscreen: 'PrintScreen',
};

const BARE_MODIFIER_KEYS = new Set([
  'control',
  'ctrl',
  'shift',
  'alt',
  'meta',
  'os',
  'super',
  'altgraph',
]);

const CODE_TO_KEY: Record<string, string> = {
  Comma: 'Comma',
  Period: 'Period',
  Slash: 'Slash',
  Backslash: 'Backslash',
  Semicolon: 'Semicolon',
  Quote: 'Quote',
  BracketLeft: 'BracketLeft',
  BracketRight: 'BracketRight',
  Minus: 'Minus',
  Equal: 'Equal',
  Backquote: 'Backquote',
  Space: 'Space',
};

const WINDOWS_RESERVED_SHORTCUTS = new Set([
  'Ctrl+Alt+Delete',
  'Ctrl+Shift+Escape',
  'Alt+Tab',
  'Alt+F4',
  'Alt+Escape',
  'Super+L',
  'Super+D',
  'Super+E',
  'Super+R',
  'Super+Tab',
  'Super+Shift+S',
  'PrintScreen',
]);

function normalizeMainKeyToken(rawKey: string): string | null {
  const trimmed = rawKey.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (BARE_MODIFIER_KEYS.has(lower) || lower in MODIFIER_ALIASES) {
    return null;
  }
  const aliased = KEY_ALIASES[lower];
  if (aliased) {
    return aliased;
  }
  if (/^[a-z]$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  if (/^[0-9]$/.test(trimmed)) {
    return trimmed;
  }
  if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return null;
}

export function normalizeAccelerator(raw: string): string | null {
  const parts = raw
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const mods = new Set<(typeof MODIFIER_ORDER)[number]>();
  let mainKey: string | null = null;

  for (const part of parts) {
    const lower = part.toLowerCase();
    const mod = MODIFIER_ALIASES[lower];
    if (mod) {
      mods.add(mod);
      continue;
    }
    const normalizedKey = normalizeMainKeyToken(part);
    if (!normalizedKey || mainKey !== null) {
      return null;
    }
    mainKey = normalizedKey;
  }

  if (!mainKey) {
    return null;
  }

  const orderedMods = MODIFIER_ORDER.filter((m) => mods.has(m));
  return orderedMods.length > 0 ? `${orderedMods.join('+')}+${mainKey}` : mainKey;
}

export function formatAcceleratorParts(accelerator: string | undefined): readonly string[] {
  if (!accelerator) return [];
  const normalized = normalizeAccelerator(accelerator) ?? accelerator;
  return normalized.split('+').map((part) => {
    if (part === 'Comma') return ',';
    if (part === 'Period') return '.';
    if (part === 'Slash') return '/';
    if (part === 'Super') return 'Win';
    return part;
  });
}

export function formatAcceleratorDisplay(accelerator: string | undefined): string {
  return formatAcceleratorParts(accelerator).join(' + ');
}

export function isWindowsReservedShortcut(accelerator: string): boolean {
  const normalized = normalizeAccelerator(accelerator);
  if (!normalized) return false;
  return WINDOWS_RESERVED_SHORTCUTS.has(normalized);
}

export function validateShortcutBinding(
  rawAccelerator: string,
  scope: ShortcutScope,
): { readonly valid: boolean; readonly normalized?: string; readonly errorKey?: string } {
  const normalized = normalizeAccelerator(rawAccelerator);
  if (!normalized) {
    return { valid: false, errorKey: 'desktopIntegration:shortcuts.validation.incomplete' };
  }

  if (isWindowsReservedShortcut(normalized)) {
    return { valid: false, errorKey: 'desktopIntegration:shortcuts.validation.reserved' };
  }

  const parts = normalized.split('+');
  const mainKey = parts[parts.length - 1] ?? '';
  const hasModifier = parts.length > 1;
  const isFunctionKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(mainKey);

  if (scope === 'global' && !hasModifier && !isFunctionKey) {
    return { valid: false, errorKey: 'desktopIntegration:shortcuts.validation.modifierRequired' };
  }

  if (scope !== 'global' && !hasModifier && !isFunctionKey && mainKey !== 'Escape') {
    return { valid: false, errorKey: 'desktopIntegration:shortcuts.validation.modifierRequired' };
  }

  return { valid: true, normalized };
}

export interface ParsedKeyboardCapture {
  readonly accelerator?: string;
  readonly pressedModifiers: readonly string[];
  readonly incomplete: boolean;
  readonly unsupportedReason?: string;
}

export function parseKeyboardEventToAccelerator(
  event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>,
): ParsedKeyboardCapture {
  const mods: string[] = [];
  if (event.ctrlKey) mods.push('Ctrl');
  if (event.altKey) mods.push('Alt');
  if (event.shiftKey) mods.push('Shift');
  if (event.metaKey) mods.push('Super');

  const keyLower = event.key.toLowerCase();
  if (BARE_MODIFIER_KEYS.has(keyLower) || keyLower === 'process' || keyLower === 'unidentified') {
    return {
      pressedModifiers: mods,
      incomplete: true,
    };
  }

  let rawKey = event.key;
  const codeAlias = CODE_TO_KEY[event.code];
  if (codeAlias) {
    rawKey = codeAlias;
  } else if (event.code.startsWith('Key') && event.code.length === 4) {
    rawKey = event.code.slice(3);
  } else if (event.code.startsWith('Digit') && event.code.length === 6) {
    rawKey = event.code.slice(5);
  }

  const normalizedKey = normalizeMainKeyToken(rawKey);
  if (!normalizedKey) {
    return {
      pressedModifiers: mods,
      incomplete: true,
      unsupportedReason: 'desktopIntegration:shortcuts.validation.unsupportedKey',
    };
  }

  const accelerator = mods.length > 0 ? `${mods.join('+')}+${normalizedKey}` : normalizedKey;
  return {
    accelerator,
    pressedModifiers: mods,
    incomplete: false,
  };
}

export interface ShortcutConflictCandidate {
  readonly id: string;
  readonly scope: ShortcutScope;
  readonly contextScope?: ShortcutContextScope;
  readonly accelerator?: string;
  readonly enabled: boolean;
}

export function detectInternalShortcutConflicts(
  bindings: readonly ShortcutConflictCandidate[],
  targetId: string,
  candidateAccelerator: string,
): readonly string[] {
  const normalizedTarget = normalizeAccelerator(candidateAccelerator);
  if (!normalizedTarget) return [];

  const target = bindings.find((b) => b.id === targetId);
  const targetScope = target?.scope ?? 'application';

  const conflicts: string[] = [];
  for (const item of bindings) {
    if (item.id === targetId || !item.enabled || !item.accelerator) continue;
    const normalizedItem = normalizeAccelerator(item.accelerator);
    if (!normalizedItem || normalizedItem !== normalizedTarget) continue;

    if (targetScope === 'global' || item.scope === 'global') {
      conflicts.push(item.id);
      continue;
    }

    if (targetScope === 'application' || item.scope === 'application') {
      conflicts.push(item.id);
      continue;
    }

    if (
      target?.contextScope === undefined ||
      item.contextScope === undefined ||
      target.contextScope === item.contextScope
    ) {
      conflicts.push(item.id);
    }
  }

  return conflicts;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if ((target as HTMLElement).isContentEditable) {
    return true;
  }
  if (target.closest('[contenteditable="true"], .monaco-editor, [role="textbox"]')) {
    return true;
  }
  return false;
}

export function matchesKeyboardEvent(event: KeyboardEvent, accelerator: string): boolean {
  const normalized = normalizeAccelerator(accelerator);
  if (!normalized) return false;
  const parsed = parseKeyboardEventToAccelerator(event);
  return parsed.accelerator === normalized;
}
