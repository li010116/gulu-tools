export type CommandCategory =
  | 'app'
  | 'navigation'
  | 'appearance'
  | 'workspace'
  | 'notifications'
  | 'tasks'
  | 'developer'
  | 'module';

export interface CommandContextSnapshot {
  readonly route: string;
  readonly isDesktopRuntime: boolean;
  readonly developerModeEnabled: boolean;
}

export interface CommandAvailability {
  readonly enabled: boolean;
  readonly reasonKey?: string;
}

export interface CommandDescriptor {
  readonly id: string;
  readonly titleKey: string;
  readonly descriptionKey?: string;
  readonly category: CommandCategory;
  readonly moduleId?: string;
  readonly iconName?: string;
  readonly keywords?: readonly string[];
  readonly implemented: boolean;
  readonly reservedForTask?: string;
  readonly showInPalette?: boolean;
  readonly requiresConfirmation?: boolean;
  readonly confirmTitleKey?: string;
  readonly confirmDescriptionKey?: string;
  readonly isAvailable?: (ctx: CommandContextSnapshot) => CommandAvailability;
  /** Local search results are transient. Only the command ID is recorded in recents. */
  readonly loadTargets?: () => Promise<
    readonly { id: string; title: string; descriptionKey: string }[]
  >;
  readonly execute: (args?: unknown) => Promise<void> | void;
}
