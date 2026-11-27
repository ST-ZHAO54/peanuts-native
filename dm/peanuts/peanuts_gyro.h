// PEANUTS: gyro aim: the phone's gyroscope moves player 1's right stick. Rate mode is Bannerlator's WinHandler pipeline (GPL-3.0, from WinNative): radial deadzone ->
// invert -> sensitivity -> adaptive one-euro smoothing -> clamp, with a minimum output over a game's stick deadzone. Off is a strict no-op: the caller keeps feeding the phone's
// six-axis sensor as before (Zelda's motion aiming).
#pragma once
#include <stdint.h>

/** One gyroscope sample in the Switch's frame (nxin_motion_to_switch), the pad's buttons and the seconds since the last sample. 1: gyro aim is on (do not feed the six-axis); 0: off. */
int pn_gyro_sample(const float rot[3], int rotation, uint64_t buttons, float dt_s);

/** The aim offset for one game input read: the current rate deflection. 1 when the stick was changed. */
int pn_gyro_poll(uint64_t buttons, float *rx, float *ry);

/** Forgets the filters, the latch and the deflection (gyro aim off, the game paused). */
void pn_gyro_reset(void);
