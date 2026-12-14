import { invokeIpc } from './client';
import type { EffectsStateDto, IpcInvokeOptions, UpdateEffectsRequest } from './types';

export function invokeEffectsGetState(options?: IpcInvokeOptions): Promise<EffectsStateDto> {
  return invokeIpc<EffectsStateDto>('effects_get_state', undefined, options);
}

export function invokeEffectsUpdateState(
  patch: UpdateEffectsRequest['patch'],
  options?: IpcInvokeOptions,
): Promise<EffectsStateDto> {
  return invokeIpc<EffectsStateDto, UpdateEffectsRequest>(
    'effects_update_state',
    { patch },
    options,
  );
}

export function invokeEffectsResetDefault(options?: IpcInvokeOptions): Promise<EffectsStateDto> {
  return invokeIpc<EffectsStateDto>('effects_reset_default', undefined, options);
}
