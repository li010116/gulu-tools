/**
 * Original authored WebGL ES 1.00 GLSL shaders for Desktop Tools Liquid Glass material.
 * Designed for broad Windows WebView2 (ANGLE / D3D11) and browser WebGL compatibility
 * without requiring Three.js or third-party shader dependencies.
 */

export const LIQUID_GLASS_VERTEX_SHADER = `
attribute vec2 aPosition;
varying vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const LIQUID_GLASS_FRAGMENT_SHADER = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uBackdropTex;
uniform vec2 uResolution;
uniform vec2 uBackdropUvOffset;
uniform vec2 uBackdropUvScale;

// Shape parameters
uniform float uShape;
uniform float uBorderRadiusPx;
uniform float uBorderWidthPx;
uniform float uEdgeSoftnessPx;
uniform float uGlassDepth;

// Optical parameters
uniform float uBlurRadius;
uniform float uRefractionStrength;
uniform float uIOR;
uniform float uDistortionStrength;
uniform float uFresnelStrength;
uniform float uChromaticAberration;
uniform float uEdgeHighlightPx;
uniform float uSpecularStrength;
uniform float uRoughness;

// Base color & surface parameters
uniform vec3 uTintRgb;
uniform float uTintOpacity;
uniform float uSaturation;
uniform float uBrightness;
uniform float uContrast;
uniform float uNoiseGrain;

// Interaction & render budget parameters
uniform vec2 uPointer;
uniform float uPointerInfluence;
uniform float uHoverProgress;
uniform float uPressProgress;
uniform float uFocusProgress;
uniform int uSampleCount;

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

float evaluateShapeSdf(vec2 px, vec2 halfSize, float shapeKind, float radiusPx) {
  if (shapeKind < 0.5) {
    // 0: Rectangle
    return sdBox(px, halfSize);
  } else if (shapeKind > 2.5) {
    // 3: Circle (inscribed in min dimension)
    float rad = min(halfSize.x, halfSize.y);
    return length(px) - rad;
  } else if (shapeKind > 1.5) {
    // 2: Capsule (pill)
    float rad = min(halfSize.x, halfSize.y);
    return sdRoundedBox(px, halfSize, rad);
  }
  // 1: Rounded Rectangle
  float clampedR = clamp(radiusPx, 0.0, min(halfSize.x, halfSize.y));
  return sdRoundedBox(px, halfSize, clampedR);
}

vec2 computeSdfNormal(vec2 px, vec2 halfSize, float shapeKind, float radiusPx) {
  float eps = 1.25;
  float dx = evaluateShapeSdf(px + vec2(eps, 0.0), halfSize, shapeKind, radiusPx)
           - evaluateShapeSdf(px - vec2(eps, 0.0), halfSize, shapeKind, radiusPx);
  float dy = evaluateShapeSdf(px + vec2(0.0, eps), halfSize, shapeKind, radiusPx)
           - evaluateShapeSdf(px - vec2(0.0, eps), halfSize, shapeKind, radiusPx);
  vec2 g = vec2(dx, dy);
  float len = length(g);
  return len > 0.0001 ? g / len : vec2(0.0, 1.0);
}

vec3 sampleBlurredBackdrop(vec2 uv, vec2 texelRadius, int taps) {
  vec3 sum = texture2D(uBackdropTex, clamp(uv, 0.001, 0.999)).rgb;
  if (taps <= 1 || (texelRadius.x <= 0.00001 && texelRadius.y <= 0.00001)) {
    return sum;
  }

  // Balanced 5-tap or High 9-tap circular kernel (capped for WebGL1 compatibility)
  vec2 o0 = vec2(0.7071, 0.7071);
  vec2 o1 = vec2(-0.7071, 0.7071);
  vec2 o2 = vec2(0.7071, -0.7071);
  vec2 o3 = vec2(-0.7071, -0.7071);

  sum += texture2D(uBackdropTex, clamp(uv + o0 * texelRadius * 0.65, 0.001, 0.999)).rgb;
  sum += texture2D(uBackdropTex, clamp(uv + o1 * texelRadius * 0.65, 0.001, 0.999)).rgb;
  sum += texture2D(uBackdropTex, clamp(uv + o2 * texelRadius * 0.65, 0.001, 0.999)).rgb;
  sum += texture2D(uBackdropTex, clamp(uv + o3 * texelRadius * 0.65, 0.001, 0.999)).rgb;

  if (taps <= 5) {
    return sum * 0.2;
  }

  sum += texture2D(uBackdropTex, clamp(uv + vec2(1.0, 0.0) * texelRadius, 0.001, 0.999)).rgb;
  sum += texture2D(uBackdropTex, clamp(uv + vec2(-1.0, 0.0) * texelRadius, 0.001, 0.999)).rgb;
  sum += texture2D(uBackdropTex, clamp(uv + vec2(0.0, 1.0) * texelRadius, 0.001, 0.999)).rgb;
  sum += texture2D(uBackdropTex, clamp(uv + vec2(0.0, -1.0) * texelRadius, 0.001, 0.999)).rgb;

  return sum / 9.0;
}

float staticGrain(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z) - 0.5;
}

vec3 adjustColor(vec3 color, float saturation, float brightness, float contrast) {
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 sat = mix(vec3(luma), color, saturation);
  vec3 con = (sat - 0.5) * contrast + 0.5;
  return clamp(con * brightness, 0.0, 1.0);
}

void main() {
  vec2 pxSize = max(uResolution, vec2(1.0));
  vec2 halfSize = pxSize * 0.5 - vec2(1.0);
  vec2 centeredPx = (vUv - 0.5) * pxSize;

  float sdf = evaluateShapeSdf(centeredPx, halfSize, uShape, uBorderRadiusPx);
  float softness = max(uEdgeSoftnessPx, 0.75);
  float alphaMask = 1.0 - smoothstep(-softness, softness, sdf);
  if (alphaMask <= 0.002) {
    discard;
  }

  // Distance inward from border [0 at rim -> 1 inside]
  float depthPx = max(uGlassDepth, 2.0);
  float inward = clamp(-sdf / depthPx, 0.0, 1.0);
  float rimFactor = 1.0 - inward;

  vec2 normal2d = computeSdfNormal(centeredPx, halfSize, uShape, uBorderRadiusPx);
  // Curved bezel dome normal: curved near rim, flat inside to keep foreground text sharp
  float slope = sin(rimFactor * 1.35) * uDistortionStrength;
  vec3 surfaceNormal = normalize(vec3(normal2d * slope, max(0.25, 1.0 - slope * 0.45)));

  // Refraction offset driven by IOR and edge curvature
  float etaDelta = max(0.0, uIOR - 1.0);
  float refractMag = uRefractionStrength * (0.4 + etaDelta * 1.4) * (0.25 + rimFactor * 1.35);
  refractMag *= (1.0 - uPressProgress * 0.18);
  vec2 baseBackdropUv = uBackdropUvOffset + vUv * uBackdropUvScale;
  vec2 refractOffset = -surfaceNormal.xy * refractMag * (1.0 + uHoverProgress * 0.12);

  vec2 blurUvRadius = (uBlurRadius / pxSize) * uBackdropUvScale * (1.0 - uPressProgress * 0.1);
  vec2 sampleUv = baseBackdropUv + refractOffset;

  vec3 refracted;
  if (uChromaticAberration > 0.00001 && rimFactor > 0.02) {
    vec2 caShift = surfaceNormal.xy * uChromaticAberration * rimFactor * (1.0 + etaDelta);
    float r = sampleBlurredBackdrop(sampleUv + caShift, blurUvRadius, uSampleCount).r;
    float g = sampleBlurredBackdrop(sampleUv, blurUvRadius, uSampleCount).g;
    float b = sampleBlurredBackdrop(sampleUv - caShift, blurUvRadius, uSampleCount).b;
    refracted = vec3(r, g, b);
  } else {
    refracted = sampleBlurredBackdrop(sampleUv, blurUvRadius, uSampleCount);
  }

  refracted = adjustColor(refracted, uSaturation, uBrightness, uContrast);

  // Tinted glass transmission
  vec3 glassColor = mix(refracted, uTintRgb, clamp(uTintOpacity, 0.0, 1.0));

  // Dynamic light direction guided by pointer + top-left desktop light source
  vec2 pointerVec = (uPointer - vUv) * vec2(pxSize.x / pxSize.y, 1.0);
  vec2 staticLight = normalize(vec2(-0.55, 0.85));
  vec2 lightDir2d = normalize(mix(staticLight, normalize(pointerVec + vec2(0.0001)), uPointerInfluence));
  vec3 lightDir = normalize(vec3(lightDir2d * 0.65, 0.76));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfVec = normalize(lightDir + viewDir);

  // Schlick Fresnel + directional specular along glass rim
  float ndotv = clamp(dot(surfaceNormal, viewDir), 0.0, 1.0);
  float fresnel = pow(1.0 - ndotv, 2.4) * uFresnelStrength;
  float shininess = mix(44.0, 8.0, clamp(uRoughness, 0.05, 1.0));
  float spec = pow(max(dot(surfaceNormal, halfVec), 0.0), shininess) * uSpecularStrength;

  // Crisp edge rim highlight + pointer proximity sheen
  float rimPx = abs(sdf);
  float edgeWidth = max(uEdgeHighlightPx, max(uBorderWidthPx, 0.75));
  float rimStroke = 1.0 - smoothstep(0.0, edgeWidth * 1.4, rimPx);
  float topEdgeBias = clamp(dot(normal2d, lightDir2d) * 0.5 + 0.5, 0.2, 1.0);
  float hoverSheen = exp(-dot(pointerVec, pointerVec) * 4.5) * uHoverProgress * 0.14 * uPointerInfluence;

  vec3 highlightColor = mix(vec3(1.0), uTintRgb * 0.5 + 0.5, 0.18);
  glassColor += highlightColor * (fresnel * 0.28 + spec * 0.36 + hoverSheen);
  glassColor += highlightColor * rimStroke * topEdgeBias * (0.24 + uSpecularStrength * 0.35 + uFocusProgress * 0.25);

  // Subtle deterministic film grain (static in space to prevent reading distraction)
  if (uNoiseGrain > 0.0001) {
    glassColor += staticGrain(gl_FragCoord.xy) * uNoiseGrain;
  }

  gl_FragColor = vec4(clamp(glassColor, 0.0, 1.0), alphaMask);
}
`;
