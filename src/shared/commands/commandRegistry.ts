import type {
  CommandAvailability,
  CommandContextSnapshot,
  CommandDescriptor,
} from './commandTypes';

const RECENT_COMMANDS_STORAGE_KEY = 'desktop-tools.recent-commands.v1';
const MAX_RECENT_COMMANDS = 8;

type RegistryListener = () => void;

export interface CommandExecutionResult {
  readonly executed: boolean;
  readonly reasonKey?: string;
}

/**
 * Shared command registry consumed by shortcuts, command palette,
 * tray actions, and notification actions.
 */
export class CommandRegistry {
  private readonly commands = new Map<string, CommandDescriptor>();
  private readonly listeners = new Set<RegistryListener>();
  private recentIds: string[] = [];

  constructor() {
    this.recentIds = this.loadRecentIds();
  }

  register(descriptor: CommandDescriptor): () => void {
    this.commands.set(descriptor.id, descriptor);
    this.notify();
    return () => {
      this.unregister(descriptor.id);
    };
  }

  registerMany(descriptors: readonly CommandDescriptor[]): () => void {
    for (const descriptor of descriptors) {
      this.commands.set(descriptor.id, descriptor);
    }
    this.notify();
    return () => {
      for (const descriptor of descriptors) {
        this.commands.delete(descriptor.id);
      }
      this.notify();
    };
  }

  unregister(commandId: string): void {
    if (this.commands.delete(commandId)) {
      this.notify();
    }
  }

  get(commandId: string): CommandDescriptor | undefined {
    return this.commands.get(commandId);
  }

  list(): readonly CommandDescriptor[] {
    return Array.from(this.commands.values());
  }

  listForPalette(ctx: CommandContextSnapshot): readonly {
    readonly command: CommandDescriptor;
    readonly availability: CommandAvailability;
  }[] {
    return this.list()
      .filter((cmd) => cmd.showInPalette !== false)
      .filter((cmd) => {
        if (cmd.id === 'nav.devtools' && !ctx.developerModeEnabled && !import.meta.env.DEV) {
          return false;
        }
        return true;
      })
      .map((command) => ({
        command,
        availability: this.getAvailability(command, ctx),
      }));
  }

  getAvailability(command: CommandDescriptor, ctx: CommandContextSnapshot): CommandAvailability {
    if (!command.implemented) {
      return {
        enabled: false,
        reasonKey: 'desktopIntegration:commands.notImplemented',
      };
    }
    if (command.isAvailable) {
      return command.isAvailable(ctx);
    }
    return { enabled: true };
  }

  getRecentIds(): readonly string[] {
    return this.recentIds;
  }

  recordRecent(commandId: string): void {
    const next = [commandId, ...this.recentIds.filter((id) => id !== commandId)].slice(
      0,
      MAX_RECENT_COMMANDS,
    );
    this.recentIds = next;
    this.saveRecentIds(next);
    this.notify();
  }

  async execute(
    commandId: string,
    ctx?: CommandContextSnapshot,
    args?: unknown,
  ): Promise<CommandExecutionResult> {
    const command = this.commands.get(commandId);
    if (!command) {
      return { executed: false, reasonKey: 'desktopIntegration:commands.notFound' };
    }
    const effectiveCtx: CommandContextSnapshot = ctx ?? {
      route: '/',
      isDesktopRuntime: false,
      developerModeEnabled: import.meta.env.DEV,
    };
    const availability = this.getAvailability(command, effectiveCtx);
    if (!availability.enabled) {
      return { executed: false, reasonKey: availability.reasonKey };
    }

    await command.execute(args);
    this.recordRecent(command.id);
    return { executed: true };
  }

  subscribe(listener: RegistryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private loadRecentIds(): string[] {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }
    try {
      const raw = window.localStorage.getItem(RECENT_COMMANDS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed
            .filter((item): item is string => typeof item === 'string')
            .slice(0, MAX_RECENT_COMMANDS)
        : [];
    } catch {
      return [];
    }
  }

  private saveRecentIds(ids: readonly string[]): void {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    try {
      window.localStorage.setItem(RECENT_COMMANDS_STORAGE_KEY, JSON.stringify(ids));
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }
}

export const commandRegistry = new CommandRegistry();
