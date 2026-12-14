import type { NavigateFunction } from 'react-router';
import { findModuleById, type AppModuleId } from './navigationConfig';

export type CrossModuleQueryParams = Readonly<
  Record<string, string | number | boolean | undefined>
>;

export function buildModuleRouteUrl(
  moduleId: AppModuleId,
  params?: CrossModuleQueryParams,
): string {
  const item = findModuleById(moduleId);
  const basePath = item?.path ?? '/overview';
  if (!params) {
    return basePath;
  }

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/**
 * Type-safe cross-module navigation entry point.
 * Keeps modules cleanly decoupled without reading another module's internal store.
 */
export function navigateToModule(
  navigate: NavigateFunction,
  moduleId: AppModuleId,
  params?: CrossModuleQueryParams,
): void {
  navigate(buildModuleRouteUrl(moduleId, params));
}
