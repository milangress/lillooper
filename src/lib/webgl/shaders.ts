// Vertex shader - handles positioning and cropping
export const vertexShaderSource = `
attribute vec2 aPos; // 0..1 unit quad
uniform vec4 uSrcRect;  // x, y, w, h (normalized 0..1) - SOURCE CROP
uniform vec4 uDestRect; // x, y, w, h (normalized 0..1) - DESTINATION POSITION

varying vec2 vTexCoord;

void main(void) {
  // Calculate destination position in 0..1 space
  vec2 destPos = uDestRect.xy + aPos * uDestRect.zw;

  // Convert destPos (0..1) to clip space (-1..1)
  // Y is flipped in WebGL clip space (1 is top, -1 is bottom) compared to DOM (0 top, 1 bottom)
  gl_Position = vec4(destPos.x * 2.0 - 1.0, (1.0 - destPos.y) * 2.0 - 1.0, 0.0, 1.0);

  // Texture Coord comes from uSrcRect (The Source Crop)
  // We map the unit quad (0..1) to the sub-region uSrcRect of the texture
  vTexCoord = uSrcRect.xy + aPos * uSrcRect.zw;
}
`;

// Fragment shader - chroma key effect
export const fragmentShaderSource = `
precision mediump float;

uniform sampler2D tex;
varying vec2 vTexCoord;

uniform vec3 keyColor;
uniform float similarity;
uniform float smoothness;
uniform float spill;
uniform bool keyEnabled;

// From https://github.com/libretro/glsl-shaders/blob/master/nnedi3/shaders/rgb-to-yuv.glsl
vec2 RGBtoUV(vec3 rgb) {
  return vec2(
    rgb.r * -0.169 + rgb.g * -0.331 + rgb.b *  0.5    + 0.5,
    rgb.r *  0.5   + rgb.g * -0.419 + rgb.b * -0.081  + 0.5
  );
}

vec4 ProcessChromaKey(vec2 texCoord) {
  vec4 rgba = texture2D(tex, texCoord);

  if (!keyEnabled) {
    return rgba;
  }

  float chromaDist = distance(RGBtoUV(texture2D(tex, texCoord).rgb), RGBtoUV(keyColor));

  float baseMask = chromaDist - similarity;
  float fullMask = pow(clamp(baseMask / smoothness, 0., 1.), 1.5);
  rgba.a = fullMask;

  float spillVal = pow(clamp(baseMask / spill, 0., 1.), 1.5);
  float desat = clamp(rgba.r * 0.2126 + rgba.g * 0.7152 + rgba.b * 0.0722, 0., 1.);
  rgba.rgb = mix(vec3(desat, desat, desat), rgba.rgb, spillVal);

  return rgba;
}

void main(void) {
  gl_FragColor = ProcessChromaKey(vTexCoord);
}
`;

// Simple passthrough fragment shader for loop video (no chroma key)
export const loopFragmentShaderSource = `
precision mediump float;

uniform sampler2D tex;
varying vec2 vTexCoord;

void main(void) {
  gl_FragColor = texture2D(tex, vTexCoord);
}
`;
