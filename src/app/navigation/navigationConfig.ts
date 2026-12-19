import {
  Activity,
  Camera,
  ClipboardList,
  FlaskConical,
  Home,
  Info,
  Network,
  Route,
  Search,
  Send,
  Settings,
  type LucideIcon,
} from 'lucide-react';
import type { IconStatus } from '@/components/icons';

export type NavGroupId = 'workbench' | 'system' | 'network' | 'efficiency' | 'application';

export type AppModuleId =
  | 'overview'
  | 'process'
  | 'monitor'
  | 'frp'
  | 'api'
  | 'clipboard'
  | 'launcher'
  | 'capture'
  | 'settings'
  | 'about'
  | 'devtools';

export type NavGroupLabelKey = `navigation:groups.${NavGroupId}`;
export type AppModuleLabelKey = `navigation:routes.${AppModuleId}`;
export type AppModuleDescriptionKey = `navigation:descriptions.${AppModuleId}`;

export interface ModuleNavigationItem {
  readonly id: AppModuleId;
  readonly group: NavGroupId;
  readonly path: `/${string}`;
  readonly icon: LucideIcon;
  readonly labelKey: AppModuleLabelKey;
  readonly descriptionKey: AppModuleDescriptionKey;
  /** True for the 7 core business tool modules (shown in Workbench & planned views). */
  readonly isBusinessModule: boolean;
  /** Only exposed in dev mode or when developer tools are explicitly enabled. */
  readonly devOnly?: boolean;
  /** Supports opening directly in an independent utility window. */
  readonly supportsUtilityWindow: boolean;
  /** True once the business module is implemented in the current build. */
  readonly implemented?: boolean;
}

export const NAV_GROUPS: readonly {
  readonly id: NavGroupId;
  readonly labelKey: NavGroupLabelKey;
}[] = [
  { id: 'workbench', labelKey: 'navigation:groups.workbench' },
  { id: 'system', labelKey: 'navigation:groups.system' },
  { id: 'network', labelKey: 'navigation:groups.network' },
  { id: 'efficiency', labelKey: 'navigation:groups.efficiency' },
  { id: 'application', labelKey: 'navigation:groups.application' },
];

export const MODULE_NAVIGATION_ITEMS: readonly ModuleNavigationItem[] = [
  {
    id: 'overview',
    group: 'workbench',
    path: '/overview',
    icon: Home,
    labelKey: 'navigation:routes.overview',
    descriptionKey: 'navigation:descriptions.overview',
    isBusinessModule: false,
    supportsUtilityWindow: false,
  },
  {
    id: 'process',
    group: 'system',
    path: '/process',
    icon: Network,
    labelKey: 'navigation:routes.process',
    descriptionKey: 'navigation:descriptions.process',
    isBusinessModule: true,
    supportsUtilityWindow: true,
    implemented: true,
  },
  {
    id: 'monitor',
    group: 'system',
    path: '/monitor',
    icon: Activity,
    labelKey: 'navigation:routes.monitor',
    descriptionKey: 'navigation:descriptions.monitor',
    isBusinessModule: true,
    supportsUtilityWindow: true,
    implemented: true,
  },
  {
    id: 'frp',
    group: 'network',
    path: '/frp',
    icon: Route,
    labelKey: 'navigation:routes.frp',
    descriptionKey: 'navigation:descriptions.frp',
    isBusinessModule: true,
    supportsUtilityWindow: true,
    implemented: true,
  },
  {
    id: 'api',
    group: 'network',
    path: '/api',
    icon: Send,
    labelKey: 'navigation:routes.api',
    descriptionKey: 'navigation:descriptions.api',
    isBusinessModule: true,
    supportsUtilityWindow: false,
    implemented: true,
  },
  {
    id: 'clipboard',
    group: 'efficiency',
    path: '/clipboard',
    icon: ClipboardList,
    labelKey: 'navigation:routes.clipboard',
    descriptionKey: 'navigation:descriptions.clipboard',
    isBusinessModule: true,
    supportsUtilityWindow: true,
    implemented: true,
  },
  {
    id: 'launcher',
    group: 'efficiency',
    path: '/launcher',
    icon: Search,
    labelKey: 'navigation:routes.launcher',
    descriptionKey: 'navigation:descriptions.launcher',
    isBusinessModule: true,
    supportsUtilityWindow: true,
  },
  {
    id: 'capture',
    group: 'efficiency',
    path: '/capture',
    icon: Camera,
    labelKey: 'navigation:routes.capture',
    descriptionKey: 'navigation:descriptions.capture',
    isBusinessModule: true,
    supportsUtilityWindow: true,
  },
  {
    id: 'settings',
    group: 'application',
    path: '/settings',
    icon: Settings,
    labelKey: 'navigation:routes.settings',
    descriptionKey: 'navigation:descriptions.settings',
    isBusinessModule: false,
    supportsUtilityWindow: true,
  },
  {
    id: 'about',
    group: 'application',
    path: '/about',
    icon: Info,
    labelKey: 'navigation:routes.about',
    descriptionKey: 'navigation:descriptions.about',
    isBusinessModule: false,
    supportsUtilityWindow: true,
  },
  {
    id: 'devtools',
    group: 'application',
    path: '/devtools',
    icon: FlaskConical,
    labelKey: 'navigation:routes.devtools',
    descriptionKey: 'navigation:descriptions.devtools',
    isBusinessModule: false,
    devOnly: true,
    supportsUtilityWindow: true,
  },
];

export interface ModuleStatusBadge {
  readonly status: IconStatus;
  readonly label?: string;
}

/**
 * Runtime status slot map populated ONLY by real active business modules.
 * Empty by default in TASK-011 — never fabricates fake running indicators.
 */
export type ModuleStatusMap = Partial<Record<AppModuleId, ModuleStatusBadge>>;

export function isDeveloperRoutesAllowed(developerModeEnabled = false): boolean {
  return (
    import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEVTOOLS === 'true' || developerModeEnabled
  );
}

export function getVisibleNavigationItems(
  developerModeEnabled = false,
): readonly ModuleNavigationItem[] {
  const allowDev = isDeveloperRoutesAllowed(developerModeEnabled);
  return MODULE_NAVIGATION_ITEMS.filter((item) => !item.devOnly || allowDev);
}

export function findModuleByPath(pathname: string): ModuleNavigationItem | undefined {
  return MODULE_NAVIGATION_ITEMS.find(
    (item) => pathname === item.path || pathname.startsWith(`${item.path}/`),
  );
}

export function findModuleById(id: string): ModuleNavigationItem | undefined {
  return MODULE_NAVIGATION_ITEMS.find((item) => item.id === id);
}
