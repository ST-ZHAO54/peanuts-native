// PEANUTS: the gyro's aim offset at the game's input read, added to player 1's right stick. Called by hle_hid.c fill() on player 1's reads, before the
// state's sticks and stick-direction buttons are written.
#pragma once
#include <stdint.h>

void pn_aim_poll(uint64_t buttons, int32_t axes[4]);
