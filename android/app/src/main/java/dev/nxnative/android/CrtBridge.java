package dev.nxnative.android;

import android.content.Context;

/** PEANUTS: the CRT filter's choice for dev.peanuts.CompanionCrt (the companion's page), as GameFilesBridge: CrtFilter is package-private */
public final class CrtBridge {
    private CrtBridge() {}

    /** The look (a DM_VK_CRT value) for the game's companion page: the game's CRT filter when "on the bottom screen" is on, else 0 */
    // Fork: CrtFilter is removed in favour of the fork's Filters, so the bottom-screen CRT look is always off
    public static int bottomMode(Context c, String titleId) { return 0; }
}
