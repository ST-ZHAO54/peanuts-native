#version 450
//============================================================================================================
//
//
//                  Copyright (c) 2025, Qualcomm Innovation Center, Inc. All rights reserved.
//                              SPDX-License-Identifier: BSD-3-Clause
//
//============================================================================================================
// Snapdragon Game Super Resolution 1 (SGSR 1) at the present (vka_present.c, DM_VK_FSR=2), ported from Qualcomm's
// sgsr/v1/include/glsl/sgsr1_shader_mobile_edge_direction.frag (https://github.com/SnapdragonStudios/snapdragon-gsr, d926f074)
// as the compute port is (./ndsr_sgsr.comp, which carries its licence):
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
// IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
// DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
// FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
// DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
// SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
// CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
// OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
// OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
//
// SPDX-License-Identifier: BSD-3-Clause
//============================================================================================================
// One output pixel per fragment; the window texture's crop (pc.crop) scaled into the picture's rectangle on the swapchain (pc.dest). The mapping is the compute port's:
// in_TEXCOORD0 = (p + 0.5) / output size, imgCoord = in_TEXCOORD0 * crop size + (-0.5, 0.5), the gather at the floor of imgCoord. Qualcomm's configuration: OperationMode 1
// (RGBA: green leads the edge test), UseEdgeDirection on, EdgeThreshold 8/255 (its value for mobile), EdgeSharpness 2.0. The result is clamped below at 0 but not above at 1,
// as the compute port does. A lower-left origin or a turned swapchain never reaches this shader (vka_present.c keeps FSR 1 for those).
layout(set = 0, binding = 0) uniform sampler2D tex;
layout(push_constant) uniform P { vec4 crop; vec4 dest; } pc;   // crop: x, y, width, height of the picture in the window texture; dest: its x, y, width, height on the swapchain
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

#if defined(UseEdgeDirection)
vec2 weightY(float dx, float dy, float c, vec3 data)
#else
vec2 weightY(float dx, float dy, float c, float data)
#endif
{
#if defined(UseEdgeDirection)
	float std = data.x;
	vec2 dir = data.yz;

	float edgeDis = ((dx*dir.y)+(dy*dir.x));
	float x = (((dx*dx)+(dy*dy))+((edgeDis*edgeDis)*((clamp(((c*c)*std),0.0,1.0)*0.7)+-1.0)));
#else
	float std = data;
	float x = ((dx*dx)+(dy* dy))* 0.55 + clamp(abs(c)*std, 0.0, 1.0);
#endif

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

void main()
{
	vec2 texSize = vec2(textureSize(tex, 0));
	vec2 in_TEXCOORD0 = (gl_FragCoord.xy - pc.dest.xy) / pc.dest.zw;
	vec2 cropSize = pc.crop.zw;

	vec4 color;
	color.xyz = textureLod(tex, (pc.crop.xy + in_TEXCOORD0.xy * cropSize) / texSize, 0.0).xyz;

	vec2 imgCoord = ((in_TEXCOORD0.xy * cropSize) + vec2(-0.5, 0.5));
	vec2 imgCoordPixel = floor(imgCoord);
	vec2 texel = 1.0 / texSize;
	vec2 coord = (pc.crop.xy + imgCoordPixel) * texel;
	vec2 pl = (imgCoord + (-imgCoordPixel));
	vec4 left = textureGather(tex, coord, OperationMode);

	float edgeVote = abs(left.z - left.y) + abs(color[OperationMode] - left.y)  + abs(color[OperationMode] - left.z) ;
	if(edgeVote > EdgeThreshold)
	{
		coord.x += texel.x;

		vec4 right = textureGather(tex, coord + vec2(texel.x, 0.0), OperationMode);
		vec4 upDown;
		upDown.xy = textureGather(tex, coord + vec2(0.0, -texel.y), OperationMode).wz;
		upDown.zw  = textureGather(tex, coord + vec2(0.0, texel.y), OperationMode).yx;

		float mean = (left.y+left.z+right.x+right.w)*0.25;
		left = left - vec4(mean);
		right = right - vec4(mean);
		upDown = upDown - vec4(mean);
		color.w = color[OperationMode] - mean;

		float sum = (((((abs(left.x)+abs(left.y))+abs(left.z))+abs(left.w))+(((abs(right.x)+abs(right.y))+abs(right.z))+abs(right.w)))+(((abs(upDown.x)+abs(upDown.y))+abs(upDown.z))+abs(upDown.w)));
		float sumMean = 1.014185e+01/sum;
		float std = (sumMean*sumMean);

#if defined(UseEdgeDirection)
		vec3 data = vec3(std, edgeDirection(left, right));
#else
		float data = std;
#endif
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
		float deltaY = clamp(EdgeSharpness*finalY, minY, maxY) - color.w;

		//smooth high contrast input
		deltaY = clamp(deltaY, -23.0 / 255.0, 23.0 / 255.0);

		color.x = max((color.x+deltaY),0.0);
		color.y = max((color.y+deltaY),0.0);
		color.z = max((color.z+deltaY),0.0);
	}

	o = vec4(color.xyz, 1.0);
}
