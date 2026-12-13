package dev.nxnative.android;

import java.util.Locale;

/**
 * The Bannerlator screen filters' controls and the host's line (Filters, DM_VK_FILTERS, dm/gfx/vk_android/vka_present.c filters_apply): CAS sharpness and Deband
 * strength 0..100 %, Color's brightness and contrast -100..100, gamma 50..250 % and saturation 0..200 %, each in 21 steps. The host takes a mode and four factors.
 * Pure, so PanelJvmTest runs it on the JVM.
 */
final class FilterValues {
    private FilterValues() {}

    static final int STEPS = 21;

    static int casAt(int i) { return 5 * clampIndex(i); }
    static int debandAt(int i) { return 5 * clampIndex(i); }
    static int brightnessAt(int i) { return -100 + 10 * clampIndex(i); }
    static int contrastAt(int i) { return -100 + 10 * clampIndex(i); }
    static int gammaAt(int i) { return 50 + 10 * clampIndex(i); }
    static int saturationAt(int i) { return 10 * clampIndex(i); }

    static int hdr10PeakAt(int i) { return 400 + 100 * clampIndex(i); }
    static int hdr10PaperAt(int i) { return 100 + 20 * clampIndex(i); }

    static int casIndex(int v) { return clamp(v, 0, 100) / 5; }
    static int debandIndex(int v) { return clamp(v, 0, 100) / 5; }
    static int brightnessIndex(int v) { return (clamp(v, -100, 100) + 100) / 10; }
    static int contrastIndex(int v) { return (clamp(v, -100, 100) + 100) / 10; }
    static int gammaIndex(int v) { return (clamp(v, 50, 250) - 50) / 10; }
    static int saturationIndex(int v) { return clamp(v, 0, 200) / 10; }
    static int hdr10PeakIndex(int v) { return (clamp(v, 400, 2400) - 400) / 100; }
    static int hdr10PaperIndex(int v) { return (clamp(v, 100, 500) - 100) / 20; }

    static boolean neutral(int mode) { return mode == 0; }

    /** The host's line: mode, then the mode's four factors, plus optional secondary filter */
    static String line(int mode, float a, float b, float c, float d) { return line(mode, a, b, c, d, 0); }
    static String line(int mode, float a, float b, float c, float d, int sec) {
        return String.format(Locale.ROOT, "DM_VK_FILTERS=%d,%.3f,%.3f,%.3f,%.3f,%d", mode, a, b, c, d, sec);
    }

    private static int clamp(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }
    private static int clampIndex(int i) { return i < 0 ? 0 : i >= STEPS ? STEPS - 1 : i; }
}
