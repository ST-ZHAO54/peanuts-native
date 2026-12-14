package dev.nxnative.android;

import java.util.Locale;

/**
 * Gyro aim's controls and the host's lines (GyroAim, DM_GYRO_* in dm/peanuts/peanuts_gyro.c). Pure, so PanelJvmTest runs it on the JVM: the activator, the
 * sensitivity/deadzone/smoothing/minimum-output steps and the line format.
 */
final class GyroValues {
    private GyroValues() {}

    static final String[] ACT_NAMES = {"L", "R", "ZL", "ZR", "Always on"};
    static final int ACT_DEFAULT = 4;   // on by default: the master switch is enough to feel it
    static final float[] SENS = {0.5f, 1.0f, 1.5f, 2.0f, 2.5f, 3.0f, 4.0f};
    static final String[] SENS_NAMES = {"0.5x", "1x", "1.5x", "2x", "2.5x", "3x", "4x"};
    static final int SENS_DEFAULT = 3;
    static final float[] DEAD = {0.0f, 0.02f, 0.05f, 0.08f, 0.12f, 0.20f};
    static final String[] DEAD_NAMES = {"Off", "0.02", "0.05", "0.08", "0.12", "0.20"};
    static final int DEAD_DEFAULT = 2;   // 0.05 rad/s: hand tremor and the gyro's bias stay out, real aiming does not
    static final float[] SMOOTH = {0.0f, 0.2f, 0.4f, 0.5f, 0.6f, 0.8f, 0.9f};
    static final String[] SMOOTH_NAMES = {"Off", "0.2", "0.4", "0.5", "0.6", "0.8", "0.9"};
    static final int SMOOTH_DEFAULT = 2;   // the adaptive filter at a mild strength: smooth at rest, raw when moving fast
    static final float[] MIN = {0.0f, 0.05f, 0.10f, 0.15f, 0.20f, 0.25f, 0.30f};
    static final String[] MIN_NAMES = {"Off", "0.05", "0.10", "0.15", "0.20", "0.25", "0.30"};
    static final int MIN_DEFAULT = 3;
    static final float[] CURVE = {0.45f, 0.55f, 0.70f, 0.85f, 1.00f, 1.15f};
    static final String[] CURVE_NAMES = {"0.45", "0.55", "0.70 (Mouse)", "0.85", "1.00 (Linear)", "1.15"};
    static final int CURVE_DEFAULT = 2;
    static final float[] YRATIO = {0.50f, 0.65f, 0.80f, 1.00f, 1.20f};
    static final String[] YRATIO_NAMES = {"50%", "65%", "80%", "100%", "120%"};
    static final int YRATIO_DEFAULT = 2;

    static int act(int a) { return a >= 0 && a < ACT_NAMES.length ? a : ACT_DEFAULT; }
    static int sens(int i) { return i >= 0 && i < SENS.length ? i : SENS_DEFAULT; }
    static int dead(int i) { return i >= 0 && i < DEAD.length ? i : DEAD_DEFAULT; }
    static int smooth(int i) { return i >= 0 && i < SMOOTH.length ? i : SMOOTH_DEFAULT; }
    static int min(int i) { return i >= 0 && i < MIN.length ? i : MIN_DEFAULT; }
    static int curve(int i) { return i >= 0 && i < CURVE.length ? i : CURVE_DEFAULT; }
    static int yratio(int i) { return i >= 0 && i < YRATIO.length ? i : YRATIO_DEFAULT; }

    /** The host's lines: the switch, the activator, Hold/Toggle, the steps and the inverts */
    static String[] lines(boolean on, int act, boolean hold, int sens, int dead, int smooth, int min, boolean invx, boolean invy) {
        return lines(on, act, hold, sens, dead, smooth, min, CURVE_DEFAULT, YRATIO_DEFAULT, invx, invy);
    }
    static String[] lines(boolean on, int act, boolean hold, int sens, int dead, int smooth, int min, int curve, int yratio, boolean invx, boolean invy) {
        return new String[] {
            "DM_GYRO_AIM=" + (on ? 1 : 0),
            "DM_GYRO_ACT=" + act(act),
            "DM_GYRO_HOLD=" + (hold ? 1 : 0),
            "DM_GYRO_SENS=" + String.format(Locale.ROOT, "%.2f", SENS[sens(sens)]),
            "DM_GYRO_DEAD=" + String.format(Locale.ROOT, "%.2f", DEAD[dead(dead)]),
            "DM_GYRO_SMOOTH=" + String.format(Locale.ROOT, "%.2f", SMOOTH[smooth(smooth)]),
            "DM_GYRO_MIN=" + String.format(Locale.ROOT, "%.2f", MIN[min(min)]),
            "DM_GYRO_CURVE=" + String.format(Locale.ROOT, "%.2f", CURVE[curve(curve)]),
            "DM_GYRO_YRATIO=" + String.format(Locale.ROOT, "%.2f", YRATIO[yratio(yratio)]),
            "DM_GYRO_INVX=" + (invx ? 1 : 0),
            "DM_GYRO_INVY=" + (invy ? 1 : 0),
        };
    }
}
