// PEANUTS: gyro aim (peanuts_gyro.h). Rate mode follows Bannerlator's WinHandler.updateGyroData (GPL-3.0, from WinNative), tuned toward a mouse: a radial
// deadzone, a one-euro smoothing that follows fast movement and smooths slow movement, a linear sensitivity, and a minimum output that clears a game's own stick
// deadzone. The settings come from the environment every 32 samples (~160 ms at 200 Hz), so the in-game panel applies live; off is a strict no-op.
#include "peanuts_gyro.h"
#include "../host/dm.h"
#include "../host/dm_input.h"
#include <math.h>
#include <pthread.h>
#include <stdlib.h>

enum { ACT_L = 0, ACT_R = 1, ACT_ZL = 2, ACT_ZR = 3, ACT_ALWAYS = 4 };
static pthread_mutex_t g_mu = PTHREAD_MUTEX_INITIALIZER;
static struct { int on, act, hold, invx, invy; float sens, dead, smooth, min; } g;
static int g_tick;               // samples until the environment is read again
static int g_latch, g_was;       // toggle mode: the latch, and the button level it edge-detects against
static float g_px, g_py;         // one-euro: the previous raw rate
static float g_dx, g_dy;         // one-euro: the low-passed rate derivative
static float g_fx, g_fy;         // one-euro: the filtered rate
static float g_x, g_y;           // the current deflection, clamped
static int g_slogged, g_plogged;

static uint64_t act_bit(void) {
    switch (g.act) {
    case ACT_R: return DM_BTN_R;
    case ACT_ZL: return DM_BTN_ZL;
    case ACT_ZR: return DM_BTN_ZR;
    default: return DM_BTN_L;
    }
}

static void read_cfg(void) {
    const char *e;
    g.on = (e = getenv("DM_GYRO_AIM")) && atoi(e) != 0;
    g.act = (e = getenv("DM_GYRO_ACT")) ? atoi(e) : ACT_ALWAYS;
    if (g.act < ACT_L || g.act > ACT_ALWAYS) g.act = ACT_ALWAYS;
    g.hold = !(e = getenv("DM_GYRO_HOLD")) || atoi(e) != 0;
    g.sens = (e = getenv("DM_GYRO_SENS")) && atof(e) > 0 ? (float)atof(e) : 2.0f;
    g.dead = (e = getenv("DM_GYRO_DEAD")) ? (float)atof(e) : 0.05f;
    if (g.dead < 0) g.dead = 0;
    g.smooth = (e = getenv("DM_GYRO_SMOOTH")) ? (float)atof(e) : 0.4f;
    if (g.smooth < 0) g.smooth = 0;
    if (g.smooth > 0.95f) g.smooth = 0.95f;
    g.min = (e = getenv("DM_GYRO_MIN")) ? (float)atof(e) : 0.15f;
    if (g.min < 0) g.min = 0;
    if (g.min > 0.9f) g.min = 0.9f;
    g.invx = (e = getenv("DM_GYRO_INVX")) && atoi(e) != 0;
    g.invy = (e = getenv("DM_GYRO_INVY")) && atoi(e) != 0;
}

static float clamp1(float v) { return v < -1.0f ? -1.0f : v > 1.0f ? 1.0f : v; }
static float alpha(float cutoff, float dt) { float rc = 1.0f / (2.0f * 3.14159265f * cutoff); return dt / (dt + rc); }

// One-euro: the cutoff rises with the rate's own speed, so a slow hold is smoothed and a fast turn stays nearly raw (no perceptible lag).
static float one_euro(float x, float *prev, float *dprev, float *fprev, float beta, float dt) {
    float d = dt > 0 ? (x - *prev) / dt : 0;
    *dprev += alpha(1.0f, dt) * (d - *dprev);
    float a = alpha(1.0f + beta * fabsf(*dprev), dt);
    *fprev += a * (x - *fprev);
    *prev = x;
    return *fprev;
}

static void forget(void) {
    g_px = g_py = g_dx = g_dy = g_fx = g_fy = g_x = g_y = 0;
    g_latch = g_was = 0;
}

int pn_gyro_sample(const float rot[3], int rotation, uint64_t buttons, float dt_s) {
    (void)rotation;
    pthread_mutex_lock(&g_mu);
    if (--g_tick <= 0) { g_tick = 32; read_cfg(); }
    if (!g.on) { forget(); pthread_mutex_unlock(&g_mu); return 0; }

    int pressed = g.act == ACT_ALWAYS || (buttons & act_bit()) != 0;
    if (!g.hold && pressed && !g_was) {
        g_latch = !g_latch;
        if (!g_latch) forget();   // latched off: recentre now
    }
    g_was = pressed;
    int active = g.act == ACT_ALWAYS || (g.hold ? pressed : g_latch);
    if (!active) { forget(); pthread_mutex_unlock(&g_mu); return 1; }

    float dx = -rot[1], dy = -rot[0];   // the Switch frame's Y (yaw) -> stick X, X (pitch) -> stick Y
    if (g.invx) dx = -dx;
    if (g.invy) dy = -dy;
    // Radial deadzone: subtract its length and keep the direction, so crossing it does not jump the stick.
    float mag = sqrtf(dx * dx + dy * dy);
    if (mag > 0) { float k = mag > g.dead ? (mag - g.dead) / mag : 0; dx *= k; dy *= k; }
    dx *= g.sens;
    dy *= g.sens;
    if (!g_slogged) { g_slogged = 1; LOG("input: gyro aim: first sample %.3f %.3f rad/s", rot[0], rot[1]); }
    if (g.smooth > 0) {
        float beta = g.smooth * 0.5f;
        dx = one_euro(dx, &g_px, &g_dx, &g_fx, beta, dt_s);
        dy = one_euro(dy, &g_py, &g_dy, &g_fy, beta, dt_s);
    } else {
        g_px = dx; g_py = dy; g_dx = g_dy = 0; g_fx = dx; g_fy = dy;
    }
    g_x = clamp1(g_fx); g_y = clamp1(g_fy);
    pthread_mutex_unlock(&g_mu);
    return 1;
}

int pn_gyro_poll(uint64_t buttons, float *rx, float *ry) {
    pthread_mutex_lock(&g_mu);
    if (!g.on) { pthread_mutex_unlock(&g_mu); return 0; }
    int active = g.act == ACT_ALWAYS || (g.hold ? (buttons & act_bit()) != 0 : g_latch);
    if (!active) { pthread_mutex_unlock(&g_mu); return 0; }
    float x = g_x, y = g_y;
    float m = sqrtf(x * x + y * y);
    if (m > 0 && m < g.min) { float k = g.min / m; x *= k; y *= k; }   // clear the game's own stick deadzone
    x = clamp1(x); y = clamp1(y);
    if (!g_plogged && (x != 0 || y != 0)) {
        g_plogged = 1;
        LOG("input: gyro aim: first right-stick output %.2f %.2f (rate)", x, y);
    }
    pthread_mutex_unlock(&g_mu);
    if (x == 0 && y == 0) return 0;
    *rx = clamp1(*rx + x);
    *ry = clamp1(*ry + y);
    return 1;
}

void pn_gyro_reset(void) {
    pthread_mutex_lock(&g_mu);
    g_tick = 0; forget();
    pthread_mutex_unlock(&g_mu);
}
