import { invokeIpc } from './client';
import type { IpcInvokeOptions, PingRequest, PingResponse, RuntimeInfoDto } from './types';

export function invokePing(message: string, options?: IpcInvokeOptions): Promise<PingResponse> {
  return invokeIpc<PingResponse, PingRequest>('ping', { message }, options);
}

export function invokeGetRuntimeInfo(options?: IpcInvokeOptions): Promise<RuntimeInfoDto> {
  return invokeIpc<RuntimeInfoDto>('get_runtime_info', undefined, options);
}
