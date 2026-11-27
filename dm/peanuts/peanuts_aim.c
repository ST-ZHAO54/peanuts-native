// PEANUTS: the gyro's aim offset at the game's read (peanuts_aim.h). Called on player 1's reads; the offset adds to the right stick.
#include "peanuts_aim.h"
#include "peanuts_gyro.h"
#include "../host/dm_input.h"
#include <math.h>

static float clamp1(float v) { return v < -1.0f ? -1.0f : v > 1.0f ? 1.0f : v; }

void pn_aim_poll(uint64_t buttons, int32_t a[4]) {
    float rx = a[2] / (float)DM_STICK_MAX, ry = a[3] / (float)DM_STICK_MAX;
    if (!pn_gyro_poll(buttons, &rx, &ry)) return;
    a[2] = (int32_t)lrintf(clamp1(rx) * DM_STICK_MAX);
    a[3] = (int32_t)lrintf(clamp1(ry) * DM_STICK_MAX);
}
