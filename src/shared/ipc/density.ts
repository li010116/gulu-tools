import type { DensityMode } from '@/design-system/density';
import { invokeIpc } from './client';
import type { DensityStateDto, IpcInvokeOptions, SetDensityModeRequest } from './types';

export function invokeDensityGetState(options?: IpcInvokeOptions): Promise<DensityStateDto> {
  return invokeIpc<DensityStateDto>('density_get_state', undefined, options);
}

export function invokeDensitySetMode(
  mode: DensityMode,
  options?: IpcInvokeOptions,
): Promise<DensityStateDto> {
  return invokeIpc<DensityStateDto, SetDensityModeRequest>('density_set_mode', { mode }, options);
}

export function invokeDensityResetDefault(options?: IpcInvokeOptions): Promise<DensityStateDto> {
  return invokeIpc<DensityStateDto>('density_reset_default', undefined, options);
}
