package dev.nxnative.android;

/**
 * One choice that sets the Resolution scale (ResScale, DM_RES_SCALE) and the Upscaler (GameUpscaler, DM_VK_NDSR/DM_VK_FSR) together, per game and as the default for
 * every game: the pairs the launcher offers, in the order shown. A pair the rows below hold another way is Custom. Pure, so PanelJvmTest runs it on the JVM.
 */
final class PicturePresets {
    private PicturePresets() {}

    /** ResScale quarters: 2 = 0.5x, 3 = 0.75x, 4 = 1x, 5 = 1.25x, 6 = 1.5x, 8 = 2x */
    static final int[] QUARTERS = {3, 4, 4, 6};
    /** GameUpscaler.MODES: 1 Bilinear, 2 FSR 1, 4 SGSR 1 (the default) */
    static final int[] UPSCALER = {4, 4, 2, 1};
    static final String[] NAMES = {"Performance (0.75x + SGSR 1)", "Balanced (1x + SGSR 1)", "Sharp (1x + FSR 1)", "Supersample (1.5x + bilinear)"};
    static final String[] SHORT = {"Performance", "Balanced", "Sharp", "Supersample"};
    static final String NOTE = "Resolution scale and Upscaler together. Resolution scale applies from the next start; a running game takes the Upscaler at once.";
    static final int CUSTOM = -1;

    static int count() { return NAMES.length; }
    static int quarters(int i) { return QUARTERS[i]; }
    static int upscaler(int i) { return UPSCALER[i]; }
    static String name(int i) { return i >= 0 && i < NAMES.length ? NAMES[i] : "Custom"; }
    static String shortName(int i) { return i >= 0 && i < SHORT.length ? SHORT[i] : "Custom"; }

    /** The preset these values are, or CUSTOM */
    static int find(int quarters, int upscaler) {
        for (int i = 0; i < QUARTERS.length; i++) if (QUARTERS[i] == quarters && UPSCALER[i] == upscaler) return i;
        return CUSTOM;
    }
}
