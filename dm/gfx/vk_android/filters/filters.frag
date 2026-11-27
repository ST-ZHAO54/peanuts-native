#version 450
// PEANUTS: the present's filters (vka_present.c filters_apply, DM_VK_FILTERS): one full-screen pass over a copy of the presented image into the swapchain image,
// after the upscaler and before the overlay. The copy keeps the picture as every present path drew it; the pass touches the picture's rectangle only, and the effects
// see it as a full frame (uv is picture-local).
//
// The effects are Bannerlator's screen-effect shaders, from github.com/The412Banner/Bannerlator (GPL-3.0): fxaa.frag, cas_ffx.frag, hdr.frag, toon.frag, ntsc.frag
// and its ColorEffect / DebandEffect shaders, adapted to this pass (a push-constant block, picture-local uv, a clamped sampler). CAS's core is AMD FidelityFX CAS,
// Copyright (c) 2017-2019 Advanced Micro Devices, Inc., SPDX-License-Identifier: MIT. See android/NOTICE.md.
//
// p: mode (0 Off, 1 FXAA, 2 CAS, 3 Fake HDR, 4 Toon, 5 NTSC, 6 Deband, 7 Color), a, b, c; q: d, the frame counter (NTSC's chroma phase);
// dest: the picture's rectangle in the swapchain. Mode parameters: CAS sharpness a; Deband strength a; Color brightness a, contrast b, gamma c, saturation d.
layout(set = 0, binding = 0) uniform sampler2D tex;
layout(push_constant) uniform P { vec4 p; vec4 q; vec4 dest; } pc;
layout(location = 0) out vec4 o;

const vec3 LUMA = vec3(0.299, 0.587, 0.114);
const vec3 REC709 = vec3(0.2126, 0.7152, 0.0722);
const mat3 YIQ = mat3(0.299, 0.587, 0.114, 0.596, -0.275, -0.321, 0.212, -0.523, 0.311);
const mat3 YIQ2RGB = mat3(1.0, 0.956, 0.621, 1.0, -0.272, -0.647, 1.0, -1.106, 1.705);
vec2 gSize;   // the copy's size
vec2 gRes;    // the picture's size, as the effects know it

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// The copy at the picture-local uv (clamped to the picture)
vec3 src(vec2 uv) {
    uv = clamp(uv, vec2(0.0), vec2(1.0));
    return textureLod(tex, (pc.dest.xy + uv * pc.dest.zw) / gSize, 0.0).rgb;
}
// The copy at a picture-local pixel, edges clamped
vec3 px(ivec2 p) {
    p = clamp(p, ivec2(0), ivec2(pc.dest.zw) - 1);
    return texelFetch(tex, ivec2(pc.dest.xy) + p, 0).rgb;
}

// Bannerlator's fxaa.frag (ported from its OpenGL FXAAEffect)
vec3 fxaa(vec2 uv, vec2 res) {
    vec2 inv = 1.0 / res;
    vec3 rgbNW = src(uv + vec2(-1.0, -1.0) * inv);
    vec3 rgbNE = src(uv + vec2( 1.0, -1.0) * inv);
    vec3 rgbSW = src(uv + vec2(-1.0,  1.0) * inv);
    vec3 rgbSE = src(uv + vec2( 1.0,  1.0) * inv);
    vec3 rgbM  = src(uv);
    float lNW = dot(rgbNW, LUMA), lNE = dot(rgbNE, LUMA), lSW = dot(rgbSW, LUMA), lSE = dot(rgbSE, LUMA), lM = dot(rgbM, LUMA);
    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
    float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    vec2 dir;
    dir.x = -((lNW + lNE) - (lSW + lSE));
    dir.y =  ((lNW + lSW) - (lNE + lSE));
    float reduce = max((lNW + lNE + lSW + lSE) * 0.25 * (1.0 / 8.0), 1.0 / 128.0);
    float minDir = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
    dir = clamp(dir * minDir, vec2(-8.0), vec2(8.0)) * inv;
    vec3 A = 0.5 * (src(uv + dir * (1.0 / 3.0 - 0.5)) + src(uv + dir * (2.0 / 3.0 - 0.5)));
    vec3 B = 0.5 * A + 0.25 * (src(uv + dir * -0.5) + src(uv + dir * 0.5));
    float lB = dot(B, LUMA);
    return (lB < lMin || lB > lMax) ? A : B;
}

// Bannerlator's cas_ffx.frag (AMD FidelityFX CAS, sharpen-only; its 5-tap circle)
vec3 cas(ivec2 sp, float sharpness) {
    float peak = -1.0 / mix(8.0, 5.0, clamp(sharpness, 0.0, 1.0));
    vec3 b = px(sp + ivec2(0, -1)), d = px(sp + ivec2(-1, 0)), e = px(sp), f = px(sp + ivec2(1, 0)), h = px(sp + ivec2(0, 1));
    float mnG = min(min(min(d.g, e.g), f.g), min(b.g, h.g));
    float mxG = max(max(max(d.g, e.g), f.g), max(b.g, h.g));
    float rcpMG = 1.0 / max(mxG, 1.0 / 1024.0);
    float ampG = clamp(min(mnG, 1.0 - mxG) * rcpMG, 0.0, 1.0);
    ampG = sqrt(ampG);
    float wG = ampG * peak;
    float rcpWeight = 1.0 / (1.0 + 4.0 * wG);
    return clamp((b * wG + d * wG + f * wG + h * wG + e) * rcpWeight, 0.0, 1.0);
}

// Bannerlator's hdr.frag (dual-radius bloom and contrast lift)
vec3 hdr(vec2 uv, vec2 res) {
    const float HDRPower = 1.30, radius1 = 0.793, radius2 = 0.870;
    vec2 p = 1.0 / res;
    vec3 color = src(uv);
    vec3 b1 = src(uv + vec2( 1.5, -1.5) * radius1 * p) + src(uv + vec2(-1.5, -1.5) * radius1 * p)
            + src(uv + vec2( 1.5,  1.5) * radius1 * p) + src(uv + vec2(-1.5,  1.5) * radius1 * p)
            + src(uv + vec2( 0.0, -2.5) * radius1 * p) + src(uv + vec2( 0.0,  2.5) * radius1 * p)
            + src(uv + vec2(-2.5,  0.0) * radius1 * p) + src(uv + vec2( 2.5,  0.0) * radius1 * p);
    b1 *= 0.005;
    vec3 b2 = src(uv + vec2( 1.5, -1.5) * radius2 * p) + src(uv + vec2(-1.5, -1.5) * radius2 * p)
            + src(uv + vec2( 1.5,  1.5) * radius2 * p) + src(uv + vec2(-1.5,  1.5) * radius2 * p)
            + src(uv + vec2( 0.0, -2.5) * radius2 * p) + src(uv + vec2( 0.0,  2.5) * radius2 * p)
            + src(uv + vec2(-2.5,  0.0) * radius2 * p) + src(uv + vec2( 2.5,  0.0) * radius2 * p);
    b2 *= 0.010;
    vec3 hdr = (color + (b2 - b1)) * (radius2 - radius1);
    vec3 blend = hdr + color;
    return pow(abs(blend), vec3(abs(HDRPower))) + hdr;
}

// Bannerlator's toon.frag (edge outline)
vec3 toon(vec2 uv, vec2 res) {
    const float edgeThreshold = 0.2;
    vec2 off = vec2(1.0) / res;
    vec3 center = src(uv), left = src(uv - vec2(off.x, 0.0)), right = src(uv + vec2(off.x, 0.0));
    vec3 up = src(uv - vec2(0.0, off.y)), down = src(uv + vec2(0.0, off.y));
    float dh = length(right - left), dv = length(up - down);
    float edge = step(edgeThreshold, dh + dv);
    return mix(center, vec3(0.0), edge);
}

// Bannerlator's ntsc.frag (YIQ chroma, scanlines, barrel warp)
vec3 ntsc(vec2 uv, vec2 res, float frame) {
    vec2 w = uv * 2.0 - 1.0;
    w += w * dot(w, w) * 0.01;
    w = w * 0.5 + 0.5;
    vec3 col = src(w);
    vec3 y = col * YIQ;
    float phase = 3.14159265 * (mod(w.y * res.y, 2.0) + frame);
    y.y *= cos(phase * 0.5);
    y.z *= sin(phase * 0.5);
    vec3 final;
    final.r = src(w + vec2(0.005, 0.0)).r;
    final.g = src(w + vec2(0.0, 0.002)).g;
    final.b = src(w - vec2(0.005, 0.0)).b;
    float scan = abs(sin(w.y * res.y * 2.0)) * 0.35;
    vec3 scanColor = col * (1.0 - scan * 0.5);
    return mix(final, scanColor, 0.7);
}

// Bannerlator's DebandEffect (interleaved gradient noise, triangular PDF)
vec3 deband(vec3 c, float strength, vec2 frag) {
    float n1 = ign(frag);
    float n2 = ign(frag + vec2(11.0, 17.0));
    return c + vec3(((n1 + n2) - 1.0) * (clamp(strength, 0.0, 1.0) / 255.0));
}

// Bannerlator's ColorEffect (brightness, contrast, saturation, gamma)
vec3 colorGrade(vec3 c, float brightness, float contrast, float gamma, float saturation) {
    c = clamp(c + clamp(brightness, -1.0, 1.0), 0.0, 1.0);
    c = (c - 0.5) * clamp(contrast + 1.0, 0.5, 2.0) + 0.5;
    vec3 grey = vec3(dot(c, REC709));
    c = mix(grey, c, clamp(saturation, 0.0, 2.0));
    return pow(c, vec3(1.0 / clamp(gamma, 0.1, 5.0)));
}

void main() {
    gSize = vec2(textureSize(tex, 0));
    gRes = pc.dest.zw;
    vec2 uv = (gl_FragCoord.xy - pc.dest.xy) / pc.dest.zw;
    ivec2 sp = ivec2(gl_FragCoord.xy - pc.dest.xy);
    int mode = int(pc.p.x + 0.5);
    float a = pc.p.y, b = pc.p.z, c = pc.p.w, d = pc.q.x;
    vec3 col = src(uv);
    if (mode == 1) col = fxaa(uv, gRes);
    else if (mode == 2) col = cas(sp, a);
    else if (mode == 3) col = hdr(uv, gRes);
    else if (mode == 4) col = toon(uv, gRes);
    else if (mode == 5) col = ntsc(uv, gRes, mod(pc.q.y, 4.0));
    else if (mode == 6) col = deband(col, a, gl_FragCoord.xy);
    else if (mode == 7) col = colorGrade(col, a, b, c, d);
    o = vec4(clamp(col, 0.0, 1.0), 1.0);
}
