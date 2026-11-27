package dev.nxnative.android;

/**
 * The present's scaling for the launcher's Upscaler choice (DM_VK_FSR): 1 FSR 1, 2 SGSR 1, 0 the blit (DM_VK_PRESENT_NEAREST makes that the nearest-neighbour blit).
 * GameUpscaler sends it with every choice; pure, so PanelJvmTest runs it on the JVM.
 */
final class PresentScale {
    private PresentScale() {}

    static final int OFF = 0, FSR = 1, SGSR = 2;

    /** GameUpscaler.MODES: 2 FSR 1, 4 SGSR 1; Nearest, Bilinear and Native leave the present's own blit */
    static int value(int mode) { return mode == 2 ? FSR : mode == 4 ? SGSR : OFF; }
}
