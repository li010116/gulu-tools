import { LIQUID_GLASS_VERTEX_SHADER } from '@/design-system/materials';

export const MAX_SHADER_SOURCE_CHARS = 8192;

export function validateCustomFragmentShader(source: string): {
  readonly ok: boolean;
  readonly error?: string;
} {
  if (source.length > MAX_SHADER_SOURCE_CHARS) {
    return {
      ok: false,
      error: `Shader exceeds ${MAX_SHADER_SOURCE_CHARS} characters safety limit.`,
    };
  }
  if (typeof document === 'undefined') {
    return { ok: true };
  }
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  if (!gl) {
    return { ok: false, error: 'WebGL context unavailable in current environment.' };
  }
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vs || !fs) {
    return { ok: false, error: 'Unable to allocate WebGL shader handles.' };
  }
  gl.shaderSource(vs, LIQUID_GLASS_VERTEX_SHADER);
  gl.compileShader(vs);
  gl.shaderSource(fs, source);
  gl.compileShader(fs);
  const compiled = gl.getShaderParameter(fs, gl.COMPILE_STATUS) as boolean;
  const log = compiled
    ? undefined
    : (gl.getShaderInfoLog(fs) ?? 'Fragment shader compilation failed.');
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return compiled ? { ok: true } : { ok: false, error: log };
}
