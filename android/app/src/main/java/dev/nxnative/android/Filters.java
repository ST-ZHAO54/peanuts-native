package dev.nxnative.android;

import android.content.Context;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.util.function.IntConsumer;

/**
 * PEANUTS: the present's screen filters: one filter chosen at a time, Off or one of FXAA, CAS, Fake HDR, Toon, NTSC, Deband and Color, with its controls under
 * the list. The shaders are Bannerlator's (GPL-3.0; CAS from AMD FidelityFX, MIT), adapted to the present pass (dm/gfx/vk_android/filters/filters.frag, DM_VK_FILTERS).
 * Per game, live in the in-game menus and sent to a running game as a DM_CTL line; Off sends the neutral line and costs no pass.
 */
final class Filters {
    private Filters() {}

    static final String MODE_KEY = "filter_mode", SEC_KEY = "filter_secondary";
    static final String CAS_KEY = "filter_cas", DEBAND_KEY = "filter_deband", COLOR_BRI_KEY = "filter_color_brightness",
            COLOR_CON_KEY = "filter_color_contrast", COLOR_GAMMA_KEY = "filter_color_gamma", COLOR_SAT_KEY = "filter_color_saturation",
            HDR_STR_KEY = "filter_hdr_strength", HDR_GLOW_KEY = "filter_hdr_glow", HDR_SHADOW_KEY = "filter_hdr_shadow", HDR_SAT_KEY = "filter_hdr_sat",
            VIB_AMT_KEY = "filter_vib_amount", VIB_WARM_KEY = "filter_vib_warmth", VIB_VIG_KEY = "filter_vib_vignette",
            FILMIC_CLARITY_KEY = "filter_filmic_clarity", FILMIC_CURVE_KEY = "filter_filmic_curve", FILMIC_EXP_KEY = "filter_filmic_exp", FILMIC_SAT_KEY = "filter_filmic_sat",
            HDR10_PEAK_KEY = "filter_hdr10_peak", HDR10_PAPER_KEY = "filter_hdr10_paper", HDR10_BOOST_KEY = "filter_hdr10_boost", HDR10_SAT_KEY = "filter_hdr10_sat";
    static final String[] MODES = {"Off", "FXAA 3.11", "CAS", "Fake HDR", "Vibrance", "Filmic Clarity", "Deband", "Color", "HDR10 (True HDR)"};
    static final String[] SEC_MODES = {"None", "FXAA 3.11", "Deband", "CAS Sharpen"};
    static final int OFF = 0, FXAA = 1, CAS = 2, HDR = 3, VIBRANCE = 4, FILMIC = 5, DEBAND = 6, COLOR = 7, HDR10 = 8;
    static final String[] VALUE_KEYS = {SEC_KEY, CAS_KEY, DEBAND_KEY, COLOR_BRI_KEY, COLOR_CON_KEY, COLOR_GAMMA_KEY, COLOR_SAT_KEY,
            HDR_STR_KEY, HDR_GLOW_KEY, HDR_SHADOW_KEY, HDR_SAT_KEY,
            VIB_AMT_KEY, VIB_WARM_KEY, VIB_VIG_KEY,
            FILMIC_CLARITY_KEY, FILMIC_CURVE_KEY, FILMIC_EXP_KEY, FILMIC_SAT_KEY,
            HDR10_PEAK_KEY, HDR10_PAPER_KEY, HDR10_BOOST_KEY, HDR10_SAT_KEY};
    static final String[] CAS_NAMES = names(0, 5, "%"), DEBAND_NAMES = names(0, 5, "%"), BRI_NAMES = names(-100, 10, ""),
            CON_NAMES = names(-100, 10, ""), GAMMA_NAMES = names(50, 10, "%"), SAT_NAMES = names(0, 10, "%"),
            HDR10_PEAK_NAMES = names(400, 100, " nits"), HDR10_PAPER_NAMES = names(100, 20, " nits");
    private static final String NOTE = "Screen filters: FXAA 3.11, CAS, Fake HDR (SDR), Vibrance, Filmic Clarity, Deband, Color, and HDR10 (True HDR when supported, else SDR fallback).";

    static int mode(Context c, String id) {
        int m = Prefs.of(c).getInt(Prefs.gameKey(MODE_KEY, id), OFF);
        return m >= 0 && m < MODES.length ? m : OFF;
    }

    /** The chosen filter (live in a running game) */
    static void mode(Context c, String id, int m) {
        Prefs.of(c).edit().putInt(Prefs.gameKey(MODE_KEY, id), m >= 0 && m < MODES.length ? m : OFF).commit();
        push(c, id);
    }

    static String label(int m) { return MODES[m >= 0 && m < MODES.length ? m : OFF]; }

    private static int get(Context c, String id, String key) {
        int def = 0;
        if (key.equals(COLOR_GAMMA_KEY) || key.equals(COLOR_SAT_KEY)) def = 100;
        else if (key.equals(HDR_STR_KEY)) def = 50;
        else if (key.equals(HDR_GLOW_KEY)) def = 40;
        else if (key.equals(HDR_SHADOW_KEY)) def = 25;
        else if (key.equals(HDR_SAT_KEY) || key.equals(FILMIC_SAT_KEY)) def = 110;
        else if (key.equals(HDR10_SAT_KEY)) def = 120;
        else if (key.equals(VIB_AMT_KEY)) def = 30;
        else if (key.equals(VIB_VIG_KEY)) def = 15;
        else if (key.equals(FILMIC_CLARITY_KEY)) def = 45;
        else if (key.equals(FILMIC_CURVE_KEY)) def = 60;
        else if (key.equals(HDR10_PEAK_KEY)) def = 1000;
        else if (key.equals(HDR10_PAPER_KEY)) def = 160;
        else if (key.equals(HDR10_BOOST_KEY)) def = 120;
        return clampKey(key, Prefs.of(c).getInt(Prefs.gameKey(key, id), def));
    }

    private static void put(Context c, String id, String key, int v) {
        Prefs.of(c).edit().putInt(Prefs.gameKey(key, id), clampKey(key, v)).commit();
        push(c, id);
    }

    /** The row's value: "Off", or the chosen filter (+ secondary filter when stacked) */
    static String summary(Context c, String id) {
        int m = mode(c, id), s = get(c, id, SEC_KEY);
        String base;
        switch (m) {
        case FXAA: base = "FXAA 3.11"; break;
        case CAS: base = "CAS " + get(c, id, CAS_KEY) + "%"; break;
        case HDR: base = "Fake HDR " + get(c, id, HDR_STR_KEY) + "%"; break;
        case VIBRANCE: base = "Vibrance " + get(c, id, VIB_AMT_KEY); break;
        case FILMIC: base = "Filmic Clarity"; break;
        case DEBAND: base = "Deband " + get(c, id, DEBAND_KEY) + "%"; break;
        case COLOR: base = "Color grade"; break;
        case HDR10: base = "HDR10 · " + get(c, id, HDR10_PEAK_KEY) + " nits"; break;
        default: return "Off";
        }
        return s > 0 && s < SEC_MODES.length ? base + " + " + SEC_MODES[s] : base;
    }

    /** The host's line for a run (env.txt lines come after it and win) */
    static String line(Context c, String id) {
        int sec = get(c, id, SEC_KEY);
        switch (mode(c, id)) {
        case FXAA: return FilterValues.line(1, 0, 0, 0, 0, sec);
        case CAS: return FilterValues.line(2, get(c, id, CAS_KEY) / 100f, 0, 0, 0, sec);
        case HDR: return FilterValues.line(3, get(c, id, HDR_STR_KEY) / 100f, get(c, id, HDR_GLOW_KEY) / 100f,
                                           get(c, id, HDR_SHADOW_KEY) / 100f, get(c, id, HDR_SAT_KEY) / 100f, sec);
        case VIBRANCE: return FilterValues.line(4, get(c, id, VIB_AMT_KEY) / 100f, get(c, id, VIB_WARM_KEY) / 100f,
                                                get(c, id, VIB_VIG_KEY) / 100f, 0, sec);
        case FILMIC: return FilterValues.line(5, get(c, id, FILMIC_CLARITY_KEY) / 100f, get(c, id, FILMIC_CURVE_KEY) / 100f,
                                              get(c, id, FILMIC_EXP_KEY) / 100f, get(c, id, FILMIC_SAT_KEY) / 100f, sec);
        case DEBAND: return FilterValues.line(6, get(c, id, DEBAND_KEY) / 100f, 0, 0, 0, sec);
        case COLOR: return FilterValues.line(7, get(c, id, COLOR_BRI_KEY) / 100f, get(c, id, COLOR_CON_KEY) / 100f,
                                             get(c, id, COLOR_GAMMA_KEY) / 100f, get(c, id, COLOR_SAT_KEY) / 100f, sec);
        case HDR10: return FilterValues.line(8, get(c, id, HDR10_PEAK_KEY), get(c, id, HDR10_PAPER_KEY),
                                             get(c, id, HDR10_BOOST_KEY) / 100f, get(c, id, HDR10_SAT_KEY) / 100f, sec);
        default: return FilterValues.line(0, 0, 0, 0, 0, 0);
        }
    }

    static void applyWindowColorMode(Context c, String id) {
        if (c instanceof android.app.Activity) {
            android.view.Window w = ((android.app.Activity) c).getWindow();
            if (w != null) w.setColorMode(mode(c, id) == HDR10 ? android.content.pm.ActivityInfo.COLOR_MODE_HDR : android.content.pm.ActivityInfo.COLOR_MODE_DEFAULT);
        }
    }

    private static void push(Context c, String id) {
        applyWindowColorMode(c, id);
        File ext = c.getExternalFilesDir(null);   // GameActivity's DM_CTL: <app files>/ctl.txt (only the running game reads it)
        if (ext == null) return;
        try (FileWriter w = new FileWriter(new File(ext, "ctl.txt"), true)) {
            w.write("env " + line(c, id) + "\n");
        } catch (IOException e) { Native.note("[RED] filters: the setting could not be sent to the game (" + e.getMessage() + "); it applies at the next start"); }
    }

    /** The quick menu's rows: the filter list and the chosen filter's controls, applied at once */
    static void rows(Context c, LinearLayout box, String id) { build(c, box, new Live(c, id)); }

    /** Game settings › Picture: the same list and controls, written together on OK */
    static void dialog(Context c, String id, Runnable done) {
        Local st = new Local(c, id);
        LinearLayout box = new LinearLayout(c);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = Ui.dp(c, 20);
        box.setPadding(pad, pad / 2, pad, 0);
        build(c, box, st);
        ScrollView scroll = new ScrollView(c);
        scroll.addView(box);
        new dev.peanuts.ui.Sheet(c).setTitle("Filters").setView(scroll)
                .setPositiveButton("OK", (d, w) -> { st.commit(); done.run(); })
                .setNegativeButton("Cancel", null).show();
    }

    private interface State {
        int mode(); void mode(int m);
        int value(String key); void value(String key, int v);
        void commit();
    }

    /** The panel's state: each change stored and sent at once */
    private static final class Live implements State {
        private final Context c; private final String id;
        Live(Context c, String id) { this.c = c; this.id = id; }
        @Override public int mode() { return Filters.mode(c, id); }
        @Override public void mode(int m) { Filters.mode(c, id, m); }
        @Override public int value(String key) { return get(c, id, key); }
        @Override public void value(String key, int v) { put(c, id, key, v); }
        @Override public void commit() {}
    }

    /** The dialog's state: kept here until OK */
    private static final class Local implements State {
        private final Context c; private final String id;
        private int mode;
        private final int[] values = new int[VALUE_KEYS.length];
        Local(Context c, String id) {
            this.c = c; this.id = id;
            mode = Filters.mode(c, id);
            for (int i = 0; i < VALUE_KEYS.length; i++) values[i] = get(c, id, VALUE_KEYS[i]);
        }
        @Override public int mode() { return mode; }
        @Override public void mode(int m) { mode = m >= 0 && m < MODES.length ? m : OFF; }
        @Override public int value(String key) { return values[indexOf(VALUE_KEYS, key)]; }
        @Override public void value(String key, int v) { values[indexOf(VALUE_KEYS, key)] = clampKey(key, v); }
        @Override public void commit() {
            android.content.SharedPreferences.Editor e = Prefs.of(c).edit();
            e.putInt(Prefs.gameKey(MODE_KEY, id), mode);
            for (int i = 0; i < VALUE_KEYS.length; i++) e.putInt(Prefs.gameKey(VALUE_KEYS[i], id), values[i]);
            e.commit();
            push(c, id);
        }
    }

    private static void build(Context c, LinearLayout box, State st) {
        RadioGroup g = new RadioGroup(c);
        for (int i = 0; i < MODES.length; i++) {
            RadioButton b = new RadioButton(c);
            b.setText(MODES[i]);
            b.setId(3500 + i);
            g.addView(b);
            if (i == st.mode()) b.setChecked(true);
        }
        box.addView(g);

        LinearLayout secRow = new LinearLayout(c); secRow.setOrientation(LinearLayout.VERTICAL); box.addView(secRow);
        addSlider(c, secRow, "Secondary filter (stack)", SEC_MODES, clamp(st.value(SEC_KEY), 0, SEC_MODES.length - 1), "None", "CAS", i -> st.value(SEC_KEY, i));

        LinearLayout cas = new LinearLayout(c); cas.setOrientation(LinearLayout.VERTICAL); box.addView(cas);
        addSlider(c, cas, "Sharpness", CAS_NAMES, FilterValues.casIndex(st.value(CAS_KEY)), "Soft", "Sharp", i -> st.value(CAS_KEY, FilterValues.casAt(i)));
        LinearLayout deb = new LinearLayout(c); deb.setOrientation(LinearLayout.VERTICAL); box.addView(deb);
        addSlider(c, deb, "Strength", DEBAND_NAMES, FilterValues.debandIndex(st.value(DEBAND_KEY)), "Off", "Max", i -> st.value(DEBAND_KEY, FilterValues.debandAt(i)));
        LinearLayout col = new LinearLayout(c); col.setOrientation(LinearLayout.VERTICAL); box.addView(col);
        addSlider(c, col, "Brightness", BRI_NAMES, FilterValues.brightnessIndex(st.value(COLOR_BRI_KEY)), "Dark", "Bright", i -> st.value(COLOR_BRI_KEY, FilterValues.brightnessAt(i)));
        addSlider(c, col, "Contrast", CON_NAMES, FilterValues.contrastIndex(st.value(COLOR_CON_KEY)), "Soft", "Strong", i -> st.value(COLOR_CON_KEY, FilterValues.contrastAt(i)));
        addSlider(c, col, "Gamma", GAMMA_NAMES, FilterValues.gammaIndex(st.value(COLOR_GAMMA_KEY)), "Darker", "Brighter", i -> st.value(COLOR_GAMMA_KEY, FilterValues.gammaAt(i)));
        addSlider(c, col, "Saturation", SAT_NAMES, FilterValues.saturationIndex(st.value(COLOR_SAT_KEY)), "Grey", "Vivid", i -> st.value(COLOR_SAT_KEY, FilterValues.saturationAt(i)));
        LinearLayout fhdr = new LinearLayout(c); fhdr.setOrientation(LinearLayout.VERTICAL); box.addView(fhdr);
        addSlider(c, fhdr, "HDR strength", CAS_NAMES, FilterValues.casIndex(st.value(HDR_STR_KEY)), "Soft", "Strong", i -> st.value(HDR_STR_KEY, FilterValues.casAt(i)));
        addSlider(c, fhdr, "Glow", CAS_NAMES, FilterValues.casIndex(st.value(HDR_GLOW_KEY)), "Off", "High", i -> st.value(HDR_GLOW_KEY, FilterValues.casAt(i)));
        addSlider(c, fhdr, "Shadow lift", CAS_NAMES, FilterValues.casIndex(st.value(HDR_SHADOW_KEY)), "Deep", "Lifted", i -> st.value(HDR_SHADOW_KEY, FilterValues.casAt(i)));
        addSlider(c, fhdr, "Saturation", SAT_NAMES, FilterValues.saturationIndex(st.value(HDR_SAT_KEY)), "Grey", "Vivid", i -> st.value(HDR_SAT_KEY, FilterValues.saturationAt(i)));
        LinearLayout vib = new LinearLayout(c); vib.setOrientation(LinearLayout.VERTICAL); box.addView(vib);
        addSlider(c, vib, "Vibrance", BRI_NAMES, FilterValues.brightnessIndex(st.value(VIB_AMT_KEY)), "Muted", "Vivid", i -> st.value(VIB_AMT_KEY, FilterValues.brightnessAt(i)));
        addSlider(c, vib, "Temperature", BRI_NAMES, FilterValues.brightnessIndex(st.value(VIB_WARM_KEY)), "Cool", "Warm", i -> st.value(VIB_WARM_KEY, FilterValues.brightnessAt(i)));
        addSlider(c, vib, "Vignette", CAS_NAMES, FilterValues.casIndex(st.value(VIB_VIG_KEY)), "Off", "Strong", i -> st.value(VIB_VIG_KEY, FilterValues.casAt(i)));
        LinearLayout filmic = new LinearLayout(c); filmic.setOrientation(LinearLayout.VERTICAL); box.addView(filmic);
        addSlider(c, filmic, "Clarity", CAS_NAMES, FilterValues.casIndex(st.value(FILMIC_CLARITY_KEY)), "Soft", "Crisp", i -> st.value(FILMIC_CLARITY_KEY, FilterValues.casAt(i)));
        addSlider(c, filmic, "Filmic tone", CAS_NAMES, FilterValues.casIndex(st.value(FILMIC_CURVE_KEY)), "Linear", "Filmic", i -> st.value(FILMIC_CURVE_KEY, FilterValues.casAt(i)));
        addSlider(c, filmic, "Exposure", BRI_NAMES, FilterValues.brightnessIndex(st.value(FILMIC_EXP_KEY)), "Dark", "Bright", i -> st.value(FILMIC_EXP_KEY, FilterValues.brightnessAt(i)));
        addSlider(c, filmic, "Saturation", SAT_NAMES, FilterValues.saturationIndex(st.value(FILMIC_SAT_KEY)), "Grey", "Vivid", i -> st.value(FILMIC_SAT_KEY, FilterValues.saturationAt(i)));
        LinearLayout hdr10 = new LinearLayout(c); hdr10.setOrientation(LinearLayout.VERTICAL); box.addView(hdr10);
        addSlider(c, hdr10, "Peak brightness", HDR10_PEAK_NAMES, FilterValues.hdr10PeakIndex(st.value(HDR10_PEAK_KEY)), "400", "2400", i -> st.value(HDR10_PEAK_KEY, FilterValues.hdr10PeakAt(i)));
        addSlider(c, hdr10, "Paper white", HDR10_PAPER_NAMES, FilterValues.hdr10PaperIndex(st.value(HDR10_PAPER_KEY)), "100", "500", i -> st.value(HDR10_PAPER_KEY, FilterValues.hdr10PaperAt(i)));
        addSlider(c, hdr10, "Highlight boost", GAMMA_NAMES, FilterValues.gammaIndex(st.value(HDR10_BOOST_KEY)), "Flat", "Punchy", i -> st.value(HDR10_BOOST_KEY, FilterValues.gammaAt(i)));
        addSlider(c, hdr10, "Saturation", SAT_NAMES, FilterValues.saturationIndex(st.value(HDR10_SAT_KEY)), "Grey", "Vivid", i -> st.value(HDR10_SAT_KEY, FilterValues.saturationAt(i)));

        Runnable sync = () -> {
            int m = st.mode();
            secRow.setVisibility(m != OFF ? android.view.View.VISIBLE : android.view.View.GONE);
            cas.setVisibility(m == CAS ? android.view.View.VISIBLE : android.view.View.GONE);
            deb.setVisibility(m == DEBAND ? android.view.View.VISIBLE : android.view.View.GONE);
            col.setVisibility(m == COLOR ? android.view.View.VISIBLE : android.view.View.GONE);
            fhdr.setVisibility(m == HDR ? android.view.View.VISIBLE : android.view.View.GONE);
            vib.setVisibility(m == VIBRANCE ? android.view.View.VISIBLE : android.view.View.GONE);
            filmic.setVisibility(m == FILMIC ? android.view.View.VISIBLE : android.view.View.GONE);
            hdr10.setVisibility(m == HDR10 ? android.view.View.VISIBLE : android.view.View.GONE);
        };
        g.setOnCheckedChangeListener((gr, id) -> { if (id >= 3500 && id < 3500 + MODES.length) { st.mode(id - 3500); sync.run(); } });
        sync.run();
        box.addView(Ui.small(c, NOTE));
    }

    private static void addSlider(Context c, LinearLayout box, String label, String[] names, int index, String left, String right, IntConsumer onChange) {
        TextView head = new TextView(c);
        box.addView(head);
        box.addView(StepSlider.view(c, label, names, index, left, right, head::setText, onChange));
    }

    private static String[] names(int from, int step, String suffix) {
        String[] a = new String[FilterValues.STEPS];
        for (int i = 0; i < a.length; i++) a[i] = String.valueOf(from + step * i) + suffix;
        return a;
    }

    private static int indexOf(String[] keys, String key) {
        for (int i = 0; i < keys.length; i++) if (keys[i].equals(key)) return i;
        return 0;
    }

    private static int clampKey(String key, int v) {
        if (key.equals(SEC_KEY)) return clamp(v, 0, SEC_MODES.length - 1);
        if (key.equals(COLOR_BRI_KEY) || key.equals(COLOR_CON_KEY) || key.equals(VIB_AMT_KEY) || key.equals(VIB_WARM_KEY) || key.equals(FILMIC_EXP_KEY)) return clamp(v, -100, 100);
        if (key.equals(COLOR_GAMMA_KEY) || key.equals(HDR10_BOOST_KEY)) return clamp(v, 50, 250);
        if (key.equals(COLOR_SAT_KEY) || key.equals(HDR_SAT_KEY) || key.equals(FILMIC_SAT_KEY) || key.equals(HDR10_SAT_KEY)) return clamp(v, 0, 200);
        if (key.equals(HDR10_PEAK_KEY)) return clamp(v, 400, 2400);
        if (key.equals(HDR10_PAPER_KEY)) return clamp(v, 100, 500);
        return clamp(v, 0, 100);
    }

    private static int clamp(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }
}
