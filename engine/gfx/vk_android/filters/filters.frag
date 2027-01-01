#version 450
// PEANUTS: the present's filters (vka_present.c filters_apply, DM_VK_FILTERS): one full-screen pass over a copy of the presented image into the swapchain image,
// after the upscaler and before the overlay. The copy keeps the picture as every present path drew it; the pass touches the picture's rectangle only, and the effects
// see it as a full frame (uv is picture-local).
//
// The effects are Bannerlator's screen-effect shaders, from github.com/The412Banner/Bannerlator (GPL-3.0): fxaa.frag, cas_ffx.frag, hdr.frag, toon.frag, ntsc.frag
// and its ColorEffect / DebandEffect shaders, adapted to this pass (a push-constant block, picture-local uv, a clamped sampler). CAS's core is AMD FidelityFX CAS,
// Copyright (c) 2017-2019 Advanced Micro Devices, Inc., SPDX-License-Identifier: MIT. See android/NOTICE.md.
//
// p: mode (0 Off, 1 FXAA 3.11, 2 CAS, 3 Fake HDR, 4 Vibrance, 5 Filmic Clarity, 6 Deband, 7 Color, 8 HDR10), a, b, c; q: d, frame counter, swap_hdr (0 SDR, 1 PQ, 2 scRGB), secondary filter (0 None, 1 FXAA 3.11, 2 Deband, 3 CAS);
// dest: the picture's rectangle in the swapchain. Mode parameters: CAS sharpness a; Fake HDR strength a, glow b, shadow lift c, saturation d;
// Vibrance vibrance a, warmth b, vignette c; Filmic Clarity clarity a, filmic b, exposure c, saturation d; Deband strength a;
// Color brightness a, contrast b, gamma c, saturation d; HDR10 peak nits a, paper white nits b, highlight boost c, saturation d.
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
vec3 srcRaw(vec2 uv) {
    uv = clamp(uv, vec2(0.0), vec2(1.0));
    return textureLod(tex, (pc.dest.xy + uv * pc.dest.zw) / gSize, 0.0).rgb;
}
int gPreMode = 0;
vec3 src(vec2 uv) { return srcRaw(uv); }
// The copy at a picture-local pixel, edges clamped
vec3 px(ivec2 p) {
    p = clamp(p, ivec2(0), ivec2(pc.dest.zw) - 1);
    return texelFetch(tex, ivec2(pc.dest.xy) + p, 0).rgb;
}

// FXAA 3.11 Quality (single-pass edge search with subpixel aliasing limit so UI/text stays sharp)
vec3 fxaa(vec2 uv, vec2 res) {
    vec2 inv = 1.0 / res;
    vec3 rgbM  = src(uv);
    vec3 rgbN  = src(uv + vec2( 0.0, -1.0) * inv);
    vec3 rgbS  = src(uv + vec2( 0.0,  1.0) * inv);
    vec3 rgbW  = src(uv + vec2(-1.0,  0.0) * inv);
    vec3 rgbE  = src(uv + vec2( 1.0,  0.0) * inv);
    float lumaM = dot(rgbM, LUMA);
    float lumaN = dot(rgbN, LUMA), lumaS = dot(rgbS, LUMA), lumaW = dot(rgbW, LUMA), lumaE = dot(rgbE, LUMA);
    float rangeMin = min(lumaM, min(min(lumaN, lumaS), min(lumaW, lumaE)));
    float rangeMax = max(lumaM, max(max(lumaN, lumaS), max(lumaW, lumaE)));
    float range = rangeMax - rangeMin;
    if (range < max(0.0312, rangeMax * 0.125)) return rgbM;

    float lumaNW = dot(src(uv + vec2(-1.0, -1.0) * inv), LUMA);
    float lumaNE = dot(src(uv + vec2( 1.0, -1.0) * inv), LUMA);
    float lumaSW = dot(src(uv + vec2(-1.0,  1.0) * inv), LUMA);
    float lumaSE = dot(src(uv + vec2( 1.0,  1.0) * inv), LUMA);

    float lumaNS = lumaN + lumaS, lumaWE = lumaW + lumaE;
    float subpixRcpRange = 1.0 / range;
    float subpixNSWE = lumaNS + lumaWE;
    float edgeHorz1 = (-2.0 * lumaM) + lumaNS;
    float edgeVert1 = (-2.0 * lumaM) + lumaWE;
    float lumaNESE = lumaNE + lumaSE, lumaNWNE = lumaNW + lumaNE;
    float edgeHorz2 = (-2.0 * lumaE) + lumaNESE;
    float edgeVert2 = (-2.0 * lumaN) + lumaNWNE;
    float lumaNWSW = lumaNW + lumaSW, lumaSWSE = lumaSW + lumaSE;
    float edgeHorz4 = (abs(edgeHorz1) * 2.0) + abs(edgeHorz2);
    float edgeVert4 = (abs(edgeVert1) * 2.0) + abs(edgeVert2);
    float edgeHorz3 = (-2.0 * lumaW) + lumaNWSW;
    float edgeVert3 = (-2.0 * lumaS) + lumaSWSE;
    float edgeHorz = abs(edgeHorz3) + edgeHorz4;
    float edgeVert = abs(edgeVert3) + edgeVert4;

    bool horzSpan = edgeHorz >= edgeVert;
    float lengthSign = horzSpan ? inv.y : inv.x;
    if (!horzSpan) { lumaN = lumaW; lumaS = lumaE; }
    float gradientN = abs(lumaN - lumaM), gradientS = abs(lumaS - lumaM);
    float lumaNN = lumaN + lumaM, lumaSS = lumaS + lumaM;
    bool pairN = gradientN >= gradientS;
    float gradient = max(gradientN, gradientS);
    if (pairN) lengthSign = -lengthSign;
    float subpixC = clamp(abs((subpixNSWE * 2.0 + lumaNWSW + lumaNESE) * (1.0 / 12.0) - lumaM) * subpixRcpRange, 0.0, 1.0);
    float subpixF = (-2.0 * subpixC + 3.0) * subpixC * subpixC;
    float subpixOffset = subpixF * subpixF * 0.50;

    vec2 posB = uv;
    if (!horzSpan) posB.x += lengthSign * 0.5;
    if (horzSpan)  posB.y += lengthSign * 0.5;
    vec2 offNP = horzSpan ? vec2(inv.x, 0.0) : vec2(0.0, inv.y);
    float lumaEndN = lumaNN * 0.5, lumaEndP = lumaNN * 0.5;
    if (!pairN) lumaNN = lumaSS;
    float gradientScaled = gradient * 0.25;
    float lumaMM = lumaM - lumaNN * 0.5;
    bool lumaMLTZero = lumaMM < 0.0;
    vec2 posN = posB - offNP, posP = posB + offNP;
    bool doneN = false, doneP = false;
    const float steps[4] = float[4](1.0, 1.5, 2.0, 4.0);
    for (int i = 0; i < 4; i++) {
        if (!doneN) lumaEndN = dot(src(posN), LUMA) - lumaNN * 0.5;
        if (!doneP) lumaEndP = dot(src(posP), LUMA) - lumaNN * 0.5;
        doneN = abs(lumaEndN) >= gradientScaled;
        doneP = abs(lumaEndP) >= gradientScaled;
        if (doneN && doneP) break;
        if (!doneN) posN -= offNP * steps[i];
        if (!doneP) posP += offNP * steps[i];
    }
    float dstN = horzSpan ? (uv.x - posN.x) : (uv.y - posN.y);
    float dstP = horzSpan ? (posP.x - uv.x) : (posP.y - uv.y);
    bool goodSpan = ((dstN < dstP ? lumaEndN : lumaEndP) < 0.0) != lumaMLTZero;
    float pixelOffset = (-min(dstN, dstP) / max(dstP + dstN, 1e-5)) + 0.5;
    float finalOffset = max(goodSpan ? pixelOffset : 0.0, subpixOffset);
    vec2 finalUv = uv;
    if (!horzSpan) finalUv.x += finalOffset * lengthSign;
    if (horzSpan)  finalUv.y += finalOffset * lengthSign;
    return src(finalUv);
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

// Enhanced Fake HDR (dual-radius local bloom, shadow lift, power contrast with soft highlight roll-off, saturation)
vec3 hdr(vec2 uv, vec2 res, float strength, float glow, float shadowLift, float sat) {
    const float radius1 = 0.793, radius2 = 0.870;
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
    float hdrPower = mix(1.0, 1.55, clamp(strength, 0.0, 1.0));
    vec3 diff = (color + (b2 - b1)) * (radius2 - radius1) * clamp(glow, 0.0, 1.5) * 2.5;
    vec3 blend = max(color + diff, vec3(0.0));
    vec3 outc = pow(blend, vec3(hdrPower)) + diff * 0.65;
    // Lift dark shadows smoothly and apply soft highlight roll-off to avoid harsh clipping
    float luma = dot(outc, REC709);
    float lift = clamp(shadowLift, 0.0, 1.0) * 0.12 * exp(-luma * 5.0);
    outc += vec3(lift);
    outc = outc / (1.0 + max(outc - 0.85, vec3(0.0)) * 0.35);
    vec3 grey = vec3(dot(outc, REC709));
    return mix(grey, outc, clamp(sat, 0.0, 2.0));
}

// True HDR10 / AutoHDR: inverse tone mapping from SDR (Rec.709) to linear HDR, then Rec.2020 PQ (ST.2084) or scRGB linear
vec3 srgbToLinear(vec3 c) {
    bvec3 lo = lessThanEqual(c, vec3(0.04045));
    return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, lo);
}
vec3 linearToSrgb(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    bvec3 lo = lessThanEqual(c, vec3(0.0031308));
    return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, lo);
}
vec3 linearToPQ(vec3 L) {
    L = clamp(L, 0.0, 1.0);   // L = nits / 10000.0
    const float m1 = 0.1593017578125;
    const float m2 = 78.84375;
    const float c1 = 0.8359375;
    const float c2 = 18.8515625;
    const float c3 = 18.6875;
    vec3 Lm1 = pow(L, vec3(m1));
    return pow((c1 + c2 * Lm1) / (1.0 + c3 * Lm1), vec3(m2));
}
const mat3 REC709_TO_REC2020 = mat3(
    0.6274040, 0.0690970, 0.0163916,
    0.3292820, 0.9195400, 0.0880132,
    0.0433136, 0.0113612, 0.8955950
);
vec3 hdr10(vec2 uv, vec2 res, float peakNits, float paperWhite, float boost, float sat, int swapHdr) {
    vec3 sdr = src(uv);
    // Subtle local micro-contrast (Clarity) before linear expansion so textures keep Fake HDR's 3D pop
    vec2 p = 1.0 / res;
    vec3 blur = (src(uv + vec2(-1.5, -1.5) * p) + src(uv + vec2(1.5, -1.5) * p)
               + src(uv + vec2(-1.5,  1.5) * p) + src(uv + vec2(1.5,  1.5) * p)
               + src(uv + vec2( 0.0, -2.5) * p) + src(uv + vec2(0.0,  2.5) * p)
               + src(uv + vec2(-2.5,  0.0) * p) + src(uv + vec2(2.5,  0.0) * p)) * 0.125;
    sdr = clamp(sdr + (sdr - blur) * 0.30, 0.0, 1.0);

    vec3 lin = srgbToLinear(sdr);
    float y = dot(lin, REC709);
    // Shadow/midtone contrast toe so raising paper white does not wash out darks
    float yRich = mix(pow(max(y, 0.0), 1.18), y, smoothstep(0.15, 0.70, y));
    // Smart vibrance + Hunt-effect saturation compensation for high-luminance OLED viewing
    float mx = max(lin.r, max(lin.g, lin.b)), mn = min(lin.r, min(lin.g, lin.b));
    float cSat = (mx - mn) / max(mx, 1e-4);
    float effSat = clamp(sat, 0.0, 2.0) * (1.0 + 0.18 * (1.0 - cSat) + 0.12 * smoothstep(0.35, 1.0, y));
    vec3 satLin = max(mix(vec3(y), lin, effSat), vec3(0.0));

    float peak = clamp(peakNits, 300.0, 2400.0);
    float pw = clamp(paperWhite, 80.0, 500.0);
    float pwr = clamp(boost, 0.5, 2.5);
    // Smooth highlight expansion above mid-tones toward peak brightness
    float hi = max(y - 0.25, 0.0) / 0.75;
    float targetNits = pw * yRich + (peak - pw) * pow(hi, pwr) * smoothstep(0.22, 0.92, y);
    vec3 linNits = satLin * (targetNits / max(y, 1e-5));
    if (swapHdr == 1) {
        vec3 rec2020 = max(REC709_TO_REC2020 * linNits, vec3(0.0));
        return linearToPQ(rec2020 / 10000.0);
    } else if (swapHdr == 2) {
        return linNits / 80.0;   // scRGB: 1.0 = 80 nits
    }
    // SDR fallback when driver/surface lacks HDR10: soft-tonemap back to SDR
    vec3 norm = linNits / max(pw, 1.0);
    return linearToSrgb(norm / (1.0 + norm * 0.25));
}

// Smart Vibrance + Color Temperature + Subtle Vignette (protects already-saturated colors & skin tones)
vec3 vibranceFilter(vec2 uv, float vib, float warmth, float vig) {
    vec3 c = src(uv);
    // Temperature: warmth > 0 warms (amber), < 0 cools (blue)
    float w = clamp(warmth, -1.0, 1.0) * 0.14;
    c = clamp(vec3(c.r * (1.0 + w), c.g * (1.0 + w * 0.2), c.b * (1.0 - w)), 0.0, 1.0);
    float mx = max(c.r, max(c.g, c.b));
    float mn = min(c.r, min(c.g, c.b));
    float sat = mx - mn;
    float luma = dot(c, REC709);
    float amount = clamp(vib, -1.0, 1.5) * (1.0 - sat);
    c = mix(vec3(luma), c, 1.0 + amount);
    // Soft vignette
    vec2 d = uv * 2.0 - 1.0;
    float v = 1.0 - clamp(vig, 0.0, 1.0) * 0.45 * dot(d, d);
    return clamp(c * v, 0.0, 1.0);
}

// ACES Filmic Tone + Local Micro-Contrast (Clarity)
vec3 filmicClarity(vec2 uv, vec2 res, float clarity, float filmic, float exposure, float sat) {
    vec2 p = 1.0 / res;
    vec3 c = src(uv);
    // Local micro-contrast (high-pass detail enhancement without haloing)
    vec3 blur = (src(uv + vec2(-1.5, -1.5) * p) + src(uv + vec2(1.5, -1.5) * p)
               + src(uv + vec2(-1.5,  1.5) * p) + src(uv + vec2(1.5,  1.5) * p)
               + src(uv + vec2( 0.0, -2.5) * p) + src(uv + vec2(0.0,  2.5) * p)
               + src(uv + vec2(-2.5,  0.0) * p) + src(uv + vec2(2.5,  0.0) * p)) * 0.125;
    vec3 detail = c - blur;
    c = clamp(c + detail * clamp(clarity, 0.0, 1.5) * 0.9, 0.0, 1.0);
    // Exposure & ACES-like filmic S-curve
    c *= exp2(clamp(exposure, -1.0, 1.0));
    vec3 lin = pow(clamp(c, 0.0, 1.0), vec3(2.2));
    vec3 aces = (lin * (2.51 * lin + 0.03)) / (lin * (2.43 * lin + 0.59) + 0.14);
    vec3 mapped = pow(clamp(aces, 0.0, 1.0), vec3(1.0 / 2.2));
    c = mix(clamp(c, 0.0, 1.0), mapped, clamp(filmic, 0.0, 1.0));
    vec3 grey = vec3(dot(c, REC709));
    return clamp(mix(grey, c, clamp(sat, 0.0, 2.0)), 0.0, 1.0);
}

// True multi-tap Deband: smooths 8-bit gradient banding while preserving edges, then applies subtle IGN dither
vec3 deband(vec2 uv, vec2 res, float strength, vec2 frag) {
    vec3 c = src(uv);
    float s = clamp(strength, 0.0, 1.0);
    if (s <= 0.001) return c;
    float radius = mix(4.0, 14.0, s);
    float thr = mix(0.006, 0.028, s);
    vec2 p = 1.0 / res;
    float n = ign(frag);
    float ang = n * 6.2831853;
    vec2 dir1 = vec2(cos(ang), sin(ang)) * radius * p;
    vec2 dir2 = vec2(-dir1.y, dir1.x);
    vec3 s1 = src(uv + dir1), s2 = src(uv - dir1), s3 = src(uv + dir2), s4 = src(uv - dir2);
    vec3 avg = (s1 + s2 + s3 + s4) * 0.25;
    vec3 diff = abs(c - avg);
    vec3 maxDiff = max(max(abs(c - s1), abs(c - s2)), max(abs(c - s3), abs(c - s4)));
    float isFlat = step(max(maxDiff.r, max(maxDiff.g, maxDiff.b)), thr) * step(max(diff.r, max(diff.g, diff.b)), thr * 0.6);
    vec3 smoothed = mix(c, avg, isFlat * 0.85);
    float n1 = ign(frag), n2 = ign(frag + vec2(11.0, 17.0));
    return clamp(smoothed + vec3(((n1 + n2) - 1.0) * (s * 0.75 / 255.0)), 0.0, 1.0);
}

// Bannerlator's ColorEffect (brightness, contrast, saturation, gamma)
vec3 colorGrade(vec3 c, float brightness, float contrast, float gamma, float saturation) {
    c = clamp(c + clamp(brightness, -1.0, 1.0), 0.0, 1.0);
    c = (c - 0.5) * clamp(contrast + 1.0, 0.5, 2.0) + 0.5;
    vec3 grey = vec3(dot(c, REC709));
    c = mix(grey, c, clamp(saturation, 0.0, 2.0));
    return pow(c, vec3(1.0 / clamp(gamma, 0.1, 5.0)));
}

// Post-CAS sharpen on an already-computed center color (for secondary CAS stacking)
vec3 postCas(vec3 e, ivec2 sp, float sharpness) {
    float peak = -1.0 / mix(8.0, 5.0, clamp(sharpness, 0.0, 1.0));
    vec3 b = px(sp + ivec2(0, -1)), d = px(sp + ivec2(-1, 0)), f = px(sp + ivec2(1, 0)), h = px(sp + ivec2(0, 1));
    float mnG = min(min(min(d.g, e.g), f.g), min(b.g, h.g));
    float mxG = max(max(max(d.g, e.g), f.g), max(b.g, h.g));
    float ampG = sqrt(clamp(min(mnG, 1.0 - mxG) / max(mxG, 1.0 / 1024.0), 0.0, 1.0));
    float wG = ampG * peak;
    return (b * wG + d * wG + f * wG + h * wG + e) / (1.0 + 4.0 * wG);
}

void main() {
    gSize = vec2(textureSize(tex, 0));
    gRes = pc.dest.zw;
    vec2 uv = (gl_FragCoord.xy - pc.dest.xy) / pc.dest.zw;
    ivec2 sp = ivec2(gl_FragCoord.xy - pc.dest.xy);
    int mode = int(pc.p.x + 0.5);
    int sec = int(pc.q.w + 0.5);
    float a = pc.p.y, b = pc.p.z, c = pc.p.w, d = pc.q.x;
    vec3 col = src(uv);
    // Secondary pre-pass (1 = FXAA 3.11, 2 = Deband) before main color/HDR pass
    if (sec == 1 && mode != 1) col = fxaa(uv, gRes);
    else if (sec == 2 && mode != 6) col = deband(uv, gRes, 0.45, gl_FragCoord.xy);

    if (mode == 1) col = fxaa(uv, gRes);
    else if (mode == 2) col = cas(sp, a);
    else if (mode == 3) {
        if (sec == 1 || sec == 2) {
            // Apply Fake HDR curve over pre-filtered pixel
            vec3 base = col;
            vec3 outc = pow(max(base, vec3(0.0)), vec3(mix(1.0, 1.55, clamp(a, 0.0, 1.0))));
            float luma = dot(outc, REC709);
            outc += vec3(clamp(c, 0.0, 1.0) * 0.12 * exp(-luma * 5.0));
            outc = outc / (1.0 + max(outc - 0.85, vec3(0.0)) * 0.35);
            col = mix(vec3(dot(outc, REC709)), outc, clamp(d, 0.0, 2.0));
        } else col = hdr(uv, gRes, a, b, c, d);
    }
    else if (mode == 4) {
        if (sec == 1 || sec == 2) {
            float w = clamp(b, -1.0, 1.0) * 0.14;
            vec3 vc = clamp(vec3(col.r * (1.0 + w), col.g * (1.0 + w * 0.2), col.b * (1.0 - w)), 0.0, 1.0);
            float sat = max(vc.r, max(vc.g, vc.b)) - min(vc.r, min(vc.g, vc.b));
            float luma = dot(vc, REC709);
            vc = mix(vec3(luma), vc, 1.0 + clamp(a, -1.0, 1.5) * (1.0 - sat));
            vec2 vd = uv * 2.0 - 1.0;
            col = clamp(vc * (1.0 - clamp(c, 0.0, 1.0) * 0.45 * dot(vd, vd)), 0.0, 1.0);
        } else col = vibranceFilter(uv, a, b, c);
    }
    else if (mode == 5) col = filmicClarity(uv, gRes, a, b, c, d);
    else if (mode == 6) col = deband(uv, gRes, a, gl_FragCoord.xy);
    else if (mode == 7) col = colorGrade(col, a, b, c, d);
    else if (mode == 8) col = hdr10(uv, gRes, a, b, c, d, int(pc.q.z + 0.5));

    // Secondary post-pass (3 = CAS Sharpen) after color/HDR pass (skip in HDR10 PQ mode to avoid ringing)
    if (sec == 3 && mode != 2 && !(mode == 8 && pc.q.z > 0.5)) col = postCas(col, sp, 0.50);
    o = vec4(mode == 8 && pc.q.z > 1.5 ? max(col, vec3(0.0)) : clamp(col, 0.0, 1.0), 1.0);
}
