#version 450
//============================================================================================================
//
//
//                  Copyright (c) 2025, Qualcomm Innovation Center, Inc. All rights reserved.
//                              SPDX-License-Identifier: BSD-3-Clause
//
//============================================================================================================
// PEANUTS: Snapdragon Game Super Resolution 1 (SGSR 1) as the present's scaling step (vka_present.c sgsr_copy, DM_VK_PRESENT_SGSR), from Qualcomm's
// sgsr/v1/include/glsl/sgsr1_shader_mobile_edge_direction.frag (https://github.com/SnapdragonStudios/snapdragon-gsr, d926f074), under its licence:
//
// Copyright (c) 2023, Qualcomm Innovation Center, Inc. All rights reserved.
//
// Redistribution and use in source and binary forms, with or without
// modification, are permitted provided that the following conditions are met:
//
// 1. Redistributions of source code must retain the above copyright notice,
//    this list of conditions and the following disclaimer.
//
// 2. Redistributions in binary form must reproduce the above copyright notice,
//    this list of conditions and the following disclaimer in the documentation
//    and/or other materials provided with the distribution.
//
// 3. Neither the name of the copyright holder nor the names of its contributors
//    may be used to endorse or promote products derived from this software
//    without specific prior written permission.
//
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
// AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
// IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
// ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
// LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
// CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
// SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
// INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
// CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
// ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
// POSSIBILITY OF SUCH DAMAGE.
//
// SPDX-License-Identifier: BSD-3-Clause
//============================================================================================================
// The window texture's crop drawn into the letterbox of the swapchain image in one pass, drawn with fsr.vert's covering triangle (as the CRT look, crt/crt.frag).
// The swapchain pixel q is turned back to the letterbox pixel by q.x * m.xy + q.y * m.zw + t (fsr_copy's turns, for a pre-rotated swapchain), and the letterbox's
// own l in 0..1 to the texture coordinate uv.xy + l * uv.zw (uv.w < 0: the texture is stored bottom-up). Qualcomm's configuration as in ../sgsr/ndsr_sgsr.comp:
// OperationMode 1 (RGBA: green leads the edge test), UseEdgeDirection, EdgeThreshold 8/255, EdgeSharpness 2.0. The input is the game's display-encoded picture and
// the target a UNORM swapchain image, so Qualcomm's clamp to 0..1 stays
precision mediump float;
precision highp int;
layout(set = 0, binding = 0) uniform mediump sampler2D ps0;
layout(push_constant) uniform P {
    ivec4 m; ivec2 t;
    highp vec2 size;          // the letterbox in pixels (dw, dh)
    highp vec4 uv;            // texture coordinates = uv.xy + l * uv.zw
    highp vec4 ViewportInfo;  // 1 / texture width, 1 / texture height, texture width, texture height
    highp vec4 mode;          // x: 0=SGSR1, 1=NIS, 2=Anime4K, 3=Lanczos2+CAS; y: sharpness (0..1)
} pc;
layout(location = 0) out vec4 o;

#define OperationMode 1
#define UseEdgeDirection
#define EdgeThreshold 8.0/255.0
#define EdgeSharpness 2.0

float fastLanczos2(float x)
{
	float wA = x-4.0;
	float wB = x*wA-wA;
	wA *= wA;
	return wB*wA;
}

vec2 weightY(float dx, float dy, float c, vec3 data)
{
	float std = data.x;
	vec2 dir = data.yz;

	float edgeDis = ((dx*dir.y)+(dy*dir.x));
	float x = (((dx*dx)+(dy*dy))+((edgeDis*edgeDis)*((clamp(((c*c)*std),0.0,1.0)*0.7)+-1.0)));

	float w = fastLanczos2(x);
	return vec2(w, w * c);
}

vec2 edgeDirection(vec4 left, vec4 right)
{
	vec2 dir;
	float RxLz = (right.x + (-left.z));
	float RwLy = (right.w + (-left.y));
	vec2 delta;
	delta.x = (RxLz + RwLy);
	delta.y = (RxLz + (-RwLy));
	float lengthInv = inversesqrt((delta.x * delta.x+ 3.075740e-05) + (delta.y * delta.y));
	dir.x = (delta.x * lengthInv);
	dir.y = (delta.y * lengthInv);
	return dir;
}

float luma709(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// Lanczos2 weight (a = 2)
float lanczos2W(float x) {
    x = abs(x);
    if (x < 1e-4) return 1.0;
    if (x >= 2.0) return 0.0;
    float px = 3.14159265 * x;
    return (sin(px) / px) * (sin(px * 0.5) / (px * 0.5));
}

// 12-tap Lanczos2 resample + 5-tap CAS sharpening
vec3 lanczos2Cas(highp vec2 tc, highp vec4 vi, float sharp) {
    highp vec2 p = tc * vi.zw - 0.5;
    highp vec2 fp = floor(p);
    vec2 f = p - fp;
    vec3 sum = vec3(0.0);
    float wsum = 0.0;
    for (int j = -1; j <= 2; j++) {
        float wy = lanczos2W(float(j) - f.y);
        for (int i = -1; i <= 2; i++) {
            if ((i == -1 || i == 2) && (j == -1 || j == 2)) continue;   // 12-tap star
            float w = lanczos2W(float(i) - f.x) * wy;
            sum += textureLod(ps0, (fp + vec2(float(i), float(j)) + 0.5) * vi.xy, 0.0).rgb * w;
            wsum += w;
        }
    }
    vec3 e = clamp(sum / max(wsum, 1e-5), 0.0, 1.0);
    if (sharp <= 0.001) return e;
    vec3 b = textureLod(ps0, tc + vec2(0.0, -vi.y), 0.0).rgb;
    vec3 d = textureLod(ps0, tc + vec2(-vi.x, 0.0), 0.0).rgb;
    vec3 fv = textureLod(ps0, tc + vec2(vi.x, 0.0), 0.0).rgb;
    vec3 h = textureLod(ps0, tc + vec2(0.0, vi.y), 0.0).rgb;
    float mnG = min(min(min(d.g, e.g), fv.g), min(b.g, h.g));
    float mxG = max(max(max(d.g, e.g), fv.g), max(b.g, h.g));
    float amp = sqrt(clamp(min(mnG, 1.0 - mxG) / max(mxG, 1e-3), 0.0, 1.0));
    float peak = -1.0 / mix(8.0, 4.5, clamp(sharp, 0.0, 1.0));
    float wG = amp * peak;
    return clamp((b * wG + d * wG + fv * wG + h * wG + e) / (1.0 + 4.0 * wG), 0.0, 1.0);
}

// NVIDIA NIS-style directional adaptive upscale + contrast-aware sharpening (no Qualcomm brightness bug)
vec3 nisUpscale(highp vec2 tc, highp vec4 vi, float sharp) {
    highp vec2 p = tc * vi.zw - 0.5;
    highp vec2 fp = floor(p);
    vec2 f = p - fp;
    highp vec2 base = (fp + 0.5) * vi.xy;
    vec3 c00 = textureLod(ps0, base, 0.0).rgb;
    vec3 c10 = textureLod(ps0, base + vec2(vi.x, 0.0), 0.0).rgb;
    vec3 c01 = textureLod(ps0, base + vec2(0.0, vi.y), 0.0).rgb;
    vec3 c11 = textureLod(ps0, base + vec2(vi.x, vi.y), 0.0).rgb;
    vec3 cN  = textureLod(ps0, tc + vec2(0.0, -vi.y), 0.0).rgb;
    vec3 cS  = textureLod(ps0, tc + vec2(0.0,  vi.y), 0.0).rgb;
    vec3 cW  = textureLod(ps0, tc + vec2(-vi.x, 0.0), 0.0).rgb;
    vec3 cE  = textureLod(ps0, tc + vec2( vi.x, 0.0), 0.0).rgb;

    float lN = luma709(cN), lS = luma709(cS), lW = luma709(cW), lE = luma709(cE);
    float gx = abs(lE - lW), gy = abs(lS - lN);
    float dirW = clamp((gx - gy) / max(gx + gy, 1e-4), -1.0, 1.0);
    // Sharper S-curve interpolation along dominant edge normal
    vec2 s = f * f * (3.0 - 2.0 * f);
    vec2 w = mix(f, s, 0.65 + 0.25 * abs(dirW));
    vec3 interp = mix(mix(c00, c10, w.x), mix(c01, c11, w.x), w.y);

    // Directional adaptive unsharp masking with anti-ringing clamp
    vec3 mn = min(min(c00, c10), min(c01, c11));
    vec3 mx = max(max(c00, c10), max(c01, c11));
    vec3 blur = (cN + cS + cW + cE) * 0.25;
    vec3 detail = interp - blur;
    float edgeMask = clamp(1.0 - max(gx, gy) * 1.5, 0.25, 1.0);
    vec3 outc = interp + detail * clamp(sharp, 0.0, 1.0) * 1.15 * edgeMask;
    return clamp(clamp(outc, mn * 0.96, mx * 1.04), 0.0, 1.0);
}

// Anime4K-style cartoon/cel-shaded edge-thinning & smooth directional upscale
vec3 anime4kUpscale(highp vec2 tc, highp vec4 vi, float sharp) {
    vec3 mc = textureLod(ps0, tc, 0.0).rgb;
    vec3 tl = textureLod(ps0, tc + vec2(-vi.x, -vi.y), 0.0).rgb;
    vec3 tcN = textureLod(ps0, tc + vec2(0.0, -vi.y), 0.0).rgb;
    vec3 tr = textureLod(ps0, tc + vec2( vi.x, -vi.y), 0.0).rgb;
    vec3 ml = textureLod(ps0, tc + vec2(-vi.x,  0.0), 0.0).rgb;
    vec3 mr = textureLod(ps0, tc + vec2( vi.x,  0.0), 0.0).rgb;
    vec3 bl = textureLod(ps0, tc + vec2(-vi.x,  vi.y), 0.0).rgb;
    vec3 bc = textureLod(ps0, tc + vec2(0.0,  vi.y), 0.0).rgb;
    vec3 br = textureLod(ps0, tc + vec2( vi.x,  vi.y), 0.0).rgb;

    // Sobel gradient for cartoon line detection
    float gx = luma709(tr + 2.0 * mr + br) - luma709(tl + 2.0 * ml + bl);
    float gy = luma709(bl + 2.0 * bc + br) - luma709(tl + 2.0 * tcN + tr);
    float grad = sqrt(gx * gx + gy * gy);

    // Push toward brightest/darkest neighbor along gradient to thin & smooth jagged lines
    vec3 minN = min(min(min(tl, tcN), min(tr, ml)), min(min(mr, bl), min(bc, br)));
    vec3 maxN = max(max(max(tl, tcN), max(tr, ml)), max(max(mr, bl), max(bc, br)));
    float lmc = luma709(mc);
    float lmin = luma709(minN), lmax = luma709(maxN);
    float pushStr = clamp(grad * (0.45 + clamp(sharp, 0.0, 1.0) * 0.75), 0.0, 0.65);
    vec3 target = (lmax - lmc) < (lmc - lmin) ? maxN : minN;
    vec3 refined = mix(mc, target, pushStr * 0.55);
    // Subtle de-ringing crispness
    vec3 avg = (tcN + bc + ml + mr) * 0.25;
    return clamp(refined + (refined - avg) * clamp(sharp, 0.0, 1.0) * 0.35, 0.0, 1.0);
}

void main()
{
	ivec2 q = ivec2(gl_FragCoord.xy);
	highp vec2 lp = vec2(q.x * pc.m.xy + q.y * pc.m.zw + pc.t) + 0.5;
	highp vec2 in_TEXCOORD0 = pc.uv.xy + (lp / pc.size) * pc.uv.zw;
	highp vec4 ViewportInfo = pc.ViewportInfo;
	int umode = int(pc.mode.x + 0.5);
	float sharp = clamp(pc.mode.y, 0.0, 1.0);
	if (umode == 1) { o = vec4(nisUpscale(in_TEXCOORD0, ViewportInfo, sharp), 1.0); return; }
	if (umode == 2) { o = vec4(anime4kUpscale(in_TEXCOORD0, ViewportInfo, sharp), 1.0); return; }
	if (umode == 3) { o = vec4(lanczos2Cas(in_TEXCOORD0, ViewportInfo, sharp), 1.0); return; }

	vec4 color;
	color.xyz = textureLod(ps0,in_TEXCOORD0.xy,0.0).xyz;

	highp vec2 imgCoord = ((in_TEXCOORD0.xy*ViewportInfo.zw)+vec2(-0.5,0.5));
	highp vec2 imgCoordPixel = floor(imgCoord);
	highp vec2 coord = (imgCoordPixel*ViewportInfo.xy);
	vec2 pl = (imgCoord+(-imgCoordPixel));
	vec4  left = textureGather(ps0,coord, OperationMode);

	float edgeVote = abs(left.z - left.y) + abs(color[OperationMode] - left.y)  + abs(color[OperationMode] - left.z) ;
	if(edgeVote > EdgeThreshold)
	{
		coord.x += ViewportInfo.x;

		vec4 right = textureGather(ps0,coord + vec2(ViewportInfo.x, 0.0), OperationMode);
		vec4 upDown;
		upDown.xy = textureGather(ps0,coord + vec2(0.0, -ViewportInfo.y),OperationMode).wz;
		upDown.zw  = textureGather(ps0,coord+ vec2(0.0, ViewportInfo.y), OperationMode).yx;

		float mean = (left.y+left.z+right.x+right.w)*0.25;
		left = left - vec4(mean);
		right = right - vec4(mean);
		upDown = upDown - vec4(mean);
		color.w =color[OperationMode] - mean;

		float sum = (((((abs(left.x)+abs(left.y))+abs(left.z))+abs(left.w))+(((abs(right.x)+abs(right.y))+abs(right.z))+abs(right.w)))+(((abs(upDown.x)+abs(upDown.y))+abs(upDown.z))+abs(upDown.w)));
		float sumMean = 1.014185e+01/sum;
		float std = (sumMean*sumMean);

		vec3 data = vec3(std, edgeDirection(left, right));
		vec2 aWY = weightY(pl.x, pl.y+1.0, upDown.x,data);
		aWY += weightY(pl.x-1.0, pl.y+1.0, upDown.y,data);
		aWY += weightY(pl.x-1.0, pl.y-2.0, upDown.z,data);
		aWY += weightY(pl.x, pl.y-2.0, upDown.w,data);
		aWY += weightY(pl.x+1.0, pl.y-1.0, left.x,data);
		aWY += weightY(pl.x, pl.y-1.0, left.y,data);
		aWY += weightY(pl.x, pl.y, left.z,data);
		aWY += weightY(pl.x+1.0, pl.y, left.w,data);
		aWY += weightY(pl.x-1.0, pl.y-1.0, right.x,data);
		aWY += weightY(pl.x-2.0, pl.y-1.0, right.y,data);
		aWY += weightY(pl.x-2.0, pl.y, right.z,data);
		aWY += weightY(pl.x-1.0, pl.y, right.w,data);

		float finalY = aWY.y/aWY.x;
		float maxY = max(max(left.y,left.z),max(right.x,right.w));
		float minY = min(min(left.y,left.z),min(right.x,right.w));
		float edgeSharp = mix(0.0, 2.8, sharp);
		float deltaY = clamp(edgeSharp*finalY, minY, maxY) -color.w;

		//smooth high contrast input
		deltaY = clamp(deltaY, -23.0 / 255.0, 23.0 / 255.0);

		color.x = clamp((color.x+deltaY),0.0,1.0);
		color.y = clamp((color.y+deltaY),0.0,1.0);
		color.z = clamp((color.z+deltaY),0.0,1.0);
	}

	o = vec4(color.xyz, 1.0);
}
