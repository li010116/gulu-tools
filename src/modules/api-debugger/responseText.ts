import { apiDebugger, type ApiResponse } from '@/shared/ipc/apiDebugger';

export const CHUNK = 256 * 1024;
export const DIFF_LIMIT = 1024 * 1024;

export function decode(base64: string) {
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

export async function readCompleteText(
  info: Pick<ApiResponse, 'id' | 'bytes'>,
  cancelled: () => boolean = () => false,
  fatal = false,
) {
  const decoder = new TextDecoder('utf-8', { fatal });
  let text = '';
  for (let offset = 0; offset < info.bytes; offset += CHUNK) {
    if (cancelled()) return '';
    text += decoder.decode(decode(await apiDebugger.read(info.id, offset, CHUNK)), {
      stream: true,
    });
  }
  return text + decoder.decode();
}

export function textBody(info: Pick<ApiResponse, 'contentType' | 'bytes'>) {
  const mime = info.contentType.split(';')[0]?.trim() ?? '';
  return (
    !info.bytes ||
    !mime ||
    /^(?:text\/|application\/(?:[\w.-]+\+)?(?:json|xml|javascript|x-www-form-urlencoded|yaml)$)/i.test(
      mime,
    )
  );
}

export function comparisonHeaders(headers: ApiResponse['headers'], masked: string) {
  return headers
    .map(({ name, value, masked: hidden }) => ({
      name: name.toLowerCase(),
      value: hidden ? masked : value,
    }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map(({ name, value }) => name + ': ' + value)
    .join('\n');
}
