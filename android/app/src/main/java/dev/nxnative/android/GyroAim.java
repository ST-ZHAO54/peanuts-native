package dev.nxnative.android;

import android.content.Context;
import android.widget.CheckBox;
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
 * PEANUTS: gyro aim: the phone's gyroscope moves the right stick, per game; off leaves the phone's gyro on the game's six-axis sensor as before (Zelda's motion
 * aiming). Rate is Bannerlator's WinHandler pipeline (GPL-3.0, from WinNative), tuned toward a mouse: a radial deadzone, an optional adaptive (one-euro) smoothing
 * that is raw at speed, a linear sensitivity and a minimum output over a game's own stick deadzone. The host does the work (dm/peanuts/peanuts_gyro.c, DM_GYRO_*).
 */
final class GyroAim {
    private GyroAim() {}

    static final String ON_KEY = "gyro_aim", ACT_KEY = "gyro_act", HOLD_KEY = "gyro_hold", SENS_KEY = "gyro_sens",
            DEAD_KEY = "gyro_dead", SMOOTH_KEY = "gyro_smooth", MIN_KEY = "gyro_min", CURVE_KEY = "gyro_curve", YRATIO_KEY = "gyro_yratio",
            INVX_KEY = "gyro_invx", INVY_KEY = "gyro_invy";
    private static final String NOTE = "Rate maps the gyro's angular velocity directly to the stick, the closest a stick gets to a mouse. Smoothing is adaptive: more at slow movement, almost none when turning fast. The minimum output lifts small movements over the game's own stick deadzone. Off leaves the phone's gyro on the game's six-axis.";

    static boolean enabled(Context c, String id) { return Prefs.of(c).getBoolean(Prefs.gameKey(ON_KEY, id), false); }
    static void enabled(Context c, String id, boolean v) { Prefs.of(c).edit().putBoolean(Prefs.gameKey(ON_KEY, id), v).commit(); push(c, id); }
    static int act(Context c, String id) { return GyroValues.act(Prefs.of(c).getInt(Prefs.gameKey(ACT_KEY, id), GyroValues.ACT_DEFAULT)); }
    static void act(Context c, String id, int v) { Prefs.of(c).edit().putInt(Prefs.gameKey(ACT_KEY, id), GyroValues.act(v)).commit(); push(c, id); }
    static boolean hold(Context c, String id) { return Prefs.of(c).getBoolean(Prefs.gameKey(HOLD_KEY, id), true); }
    static void hold(Context c, String id, boolean v) { Prefs.of(c).edit().putBoolean(Prefs.gameKey(HOLD_KEY, id), v).commit(); push(c, id); }
    static int sens(Context c, String id) { return GyroValues.sens(Prefs.of(c).getInt(Prefs.gameKey(SENS_KEY, id), GyroValues.SENS_DEFAULT)); }
    static void sens(Context c, String id, int v) { Prefs.of(c).edit().putInt(Prefs.gameKey(SENS_KEY, id), GyroValues.sens(v)).commit(); push(c, id); }
    static int dead(Context c, String id) { return GyroValues.dead(Prefs.of(c).getInt(Prefs.gameKey(DEAD_KEY, id), GyroValues.DEAD_DEFAULT)); }
    static void dead(Context c, String id, int v) { Prefs.of(c).edit().putInt(Prefs.gameKey(DEAD_KEY, id), GyroValues.dead(v)).commit(); push(c, id); }
    static int smooth(Context c, String id) { return GyroValues.smooth(Prefs.of(c).getInt(Prefs.gameKey(SMOOTH_KEY, id), GyroValues.SMOOTH_DEFAULT)); }
    static void smooth(Context c, String id, int v) { Prefs.of(c).edit().putInt(Prefs.gameKey(SMOOTH_KEY, id), GyroValues.smooth(v)).commit(); push(c, id); }
    static int min(Context c, String id) { return GyroValues.min(Prefs.of(c).getInt(Prefs.gameKey(MIN_KEY, id), GyroValues.MIN_DEFAULT)); }
    static void min(Context c, String id, int v) { Prefs.of(c).edit().putInt(Prefs.gameKey(MIN_KEY, id), GyroValues.min(v)).commit(); push(c, id); }
    static int curve(Context c, String id) { return GyroValues.curve(Prefs.of(c).getInt(Prefs.gameKey(CURVE_KEY, id), GyroValues.CURVE_DEFAULT)); }
    static void curve(Context c, String id, int v) { Prefs.of(c).edit().putInt(Prefs.gameKey(CURVE_KEY, id), GyroValues.curve(v)).commit(); push(c, id); }
    static int yratio(Context c, String id) { return GyroValues.yratio(Prefs.of(c).getInt(Prefs.gameKey(YRATIO_KEY, id), GyroValues.YRATIO_DEFAULT)); }
    static void yratio(Context c, String id, int v) { Prefs.of(c).edit().putInt(Prefs.gameKey(YRATIO_KEY, id), GyroValues.yratio(v)).commit(); push(c, id); }
    static boolean invx(Context c, String id) { return Prefs.of(c).getBoolean(Prefs.gameKey(INVX_KEY, id), false); }
    static void invx(Context c, String id, boolean v) { Prefs.of(c).edit().putBoolean(Prefs.gameKey(INVX_KEY, id), v).commit(); push(c, id); }
    static boolean invy(Context c, String id) { return Prefs.of(c).getBoolean(Prefs.gameKey(INVY_KEY, id), false); }
    static void invy(Context c, String id, boolean v) { Prefs.of(c).edit().putBoolean(Prefs.gameKey(INVY_KEY, id), v).commit(); push(c, id); }

    /** The row's value: "Off", else the activator, Hold/Toggle and sensitivity */
    static String summary(Context c, String id) {
        if (!enabled(c, id)) return "Off";
        return GyroValues.ACT_NAMES[act(c, id)] + (hold(c, id) ? " · Hold" : " · Toggle") + " · " + GyroValues.SENS_NAMES[sens(c, id)];
    }

    static String[] lines(Context c, String id) {
        return GyroValues.lines(enabled(c, id), act(c, id), hold(c, id), sens(c, id), dead(c, id), smooth(c, id), min(c, id), curve(c, id), yratio(c, id), invx(c, id), invy(c, id));
    }

    /** The host's switches for a run (env.txt lines come after these and win) */
    static void env(Context c, String id, java.util.List<String> env) { for (String l : lines(c, id)) env.add(l); }

    private static void push(Context c, String id) {
        File ext = c.getExternalFilesDir(null);   // GameActivity's DM_CTL: <app files>/ctl.txt (only the running game reads it)
        if (ext == null) return;
        try (FileWriter w = new FileWriter(new File(ext, "ctl.txt"), true)) {
            StringBuilder b = new StringBuilder();
            for (String l : lines(c, id)) b.append("env ").append(l).append('\n');
            w.write(b.toString());
        } catch (IOException e) { Native.note("[RED] gyro aim: the setting could not be sent to the game (" + e.getMessage() + "); it applies at the next start"); }
    }

    /** The in-game panel's rows: the switch and, under it, the activator, activation and tuning, applied at once */
    static void rows(Context c, LinearLayout box, String id) { build(c, box, new Live(c, id)); }

    /** Game settings › Controls: the same rows, written together on OK */
    static void dialog(Context c, String id, Runnable done) {
        Local st = new Local(c, id);
        LinearLayout box = new LinearLayout(c);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = Ui.dp(c, 20);
        box.setPadding(pad, pad / 2, pad, 0);
        build(c, box, st);
        ScrollView scroll = new ScrollView(c);
        scroll.addView(box);
        new dev.peanuts.ui.Sheet(c).setTitle("Gyro aim").setView(scroll)
                .setPositiveButton("OK", (d, w) -> { st.commit(); done.run(); })
                .setNegativeButton("Cancel", null).show();
    }

    private interface State {
        boolean on(); void on(boolean v);
        int act(); void act(int v);
        boolean hold(); void hold(boolean v);
        int sens(); void sens(int v);
        int dead(); void dead(int v);
        int smooth(); void smooth(int v);
        int min(); void min(int v);
        int curve(); void curve(int v);
        int yratio(); void yratio(int v);
        boolean invx(); void invx(boolean v);
        boolean invy(); void invy(boolean v);
        void commit();
    }

    private static final class Live implements State {
        private final Context c; private final String id;
        Live(Context c, String id) { this.c = c; this.id = id; }
        @Override public boolean on() { return GyroAim.enabled(c, id); }
        @Override public void on(boolean v) { GyroAim.enabled(c, id, v); }
        @Override public int act() { return GyroAim.act(c, id); }
        @Override public void act(int v) { GyroAim.act(c, id, v); }
        @Override public boolean hold() { return GyroAim.hold(c, id); }
        @Override public void hold(boolean v) { GyroAim.hold(c, id, v); }
        @Override public int sens() { return GyroAim.sens(c, id); }
        @Override public void sens(int v) { GyroAim.sens(c, id, v); }
        @Override public int dead() { return GyroAim.dead(c, id); }
        @Override public void dead(int v) { GyroAim.dead(c, id, v); }
        @Override public int smooth() { return GyroAim.smooth(c, id); }
        @Override public void smooth(int v) { GyroAim.smooth(c, id, v); }
        @Override public int min() { return GyroAim.min(c, id); }
        @Override public void min(int v) { GyroAim.min(c, id, v); }
        @Override public int curve() { return GyroAim.curve(c, id); }
        @Override public void curve(int v) { GyroAim.curve(c, id, v); }
        @Override public int yratio() { return GyroAim.yratio(c, id); }
        @Override public void yratio(int v) { GyroAim.yratio(c, id, v); }
        @Override public boolean invx() { return GyroAim.invx(c, id); }
        @Override public void invx(boolean v) { GyroAim.invx(c, id, v); }
        @Override public boolean invy() { return GyroAim.invy(c, id); }
        @Override public void invy(boolean v) { GyroAim.invy(c, id, v); }
        @Override public void commit() {}
    }

    private static final class Local implements State {
        private final Context c; private final String id;
        private boolean on, hold, invx, invy;
        private int act, sens, dead, smooth, min, curve, yratio;
        Local(Context c, String id) {
            this.c = c; this.id = id;
            on = GyroAim.enabled(c, id); act = GyroAim.act(c, id); hold = GyroAim.hold(c, id);
            sens = GyroAim.sens(c, id); dead = GyroAim.dead(c, id); smooth = GyroAim.smooth(c, id); min = GyroAim.min(c, id);
            curve = GyroAim.curve(c, id); yratio = GyroAim.yratio(c, id);
            invx = GyroAim.invx(c, id); invy = GyroAim.invy(c, id);
        }
        @Override public boolean on() { return on; }
        @Override public void on(boolean v) { on = v; }
        @Override public int act() { return act; }
        @Override public void act(int v) { act = GyroValues.act(v); }
        @Override public boolean hold() { return hold; }
        @Override public void hold(boolean v) { hold = v; }
        @Override public int sens() { return sens; }
        @Override public void sens(int v) { sens = GyroValues.sens(v); }
        @Override public int dead() { return dead; }
        @Override public void dead(int v) { dead = GyroValues.dead(v); }
        @Override public int smooth() { return smooth; }
        @Override public void smooth(int v) { smooth = GyroValues.smooth(v); }
        @Override public int min() { return min; }
        @Override public void min(int v) { min = GyroValues.min(v); }
        @Override public int curve() { return curve; }
        @Override public void curve(int v) { curve = GyroValues.curve(v); }
        @Override public int yratio() { return yratio; }
        @Override public void yratio(int v) { yratio = GyroValues.yratio(v); }
        @Override public boolean invx() { return invx; }
        @Override public void invx(boolean v) { invx = v; }
        @Override public boolean invy() { return invy; }
        @Override public void invy(boolean v) { invy = v; }
        @Override public void commit() {
            Prefs.of(c).edit().putBoolean(Prefs.gameKey(ON_KEY, id), on)
                    .putInt(Prefs.gameKey(ACT_KEY, id), act).putBoolean(Prefs.gameKey(HOLD_KEY, id), hold)
                    .putInt(Prefs.gameKey(SENS_KEY, id), sens).putInt(Prefs.gameKey(DEAD_KEY, id), dead)
                    .putInt(Prefs.gameKey(SMOOTH_KEY, id), smooth).putInt(Prefs.gameKey(MIN_KEY, id), min)
                    .putInt(Prefs.gameKey(CURVE_KEY, id), curve).putInt(Prefs.gameKey(YRATIO_KEY, id), yratio)
                    .putBoolean(Prefs.gameKey(INVX_KEY, id), invx).putBoolean(Prefs.gameKey(INVY_KEY, id), invy).commit();
            push(c, id);
        }
    }

    private static void build(Context c, LinearLayout box, State st) {
        CheckBox master = new CheckBox(c);
        master.setText("Gyro aim");
        master.setChecked(st.on());
        box.addView(master);

        LinearLayout body = new LinearLayout(c);
        body.setOrientation(LinearLayout.VERTICAL);
        box.addView(body);

        TextView ah = new TextView(c); ah.setText("Activator"); body.addView(ah);
        RadioGroup ag = new RadioGroup(c);
        for (int i = 0; i < GyroValues.ACT_NAMES.length; i++) {
            RadioButton b = new RadioButton(c); b.setText(GyroValues.ACT_NAMES[i]); b.setId(3600 + i); ag.addView(b);
            if (i == st.act()) b.setChecked(true);
        }
        ag.setOnCheckedChangeListener((g, id) -> { if (id >= 3600 && id < 3600 + GyroValues.ACT_NAMES.length) st.act(id - 3600); });
        body.addView(ag);

        TextView th = new TextView(c); th.setText("Activation"); body.addView(th);
        RadioGroup tg = new RadioGroup(c);
        RadioButton hold = new RadioButton(c); hold.setText("Hold"); hold.setId(3610); tg.addView(hold);
        RadioButton toggle = new RadioButton(c); toggle.setText("Toggle"); toggle.setId(3611); tg.addView(toggle);
        (st.hold() ? hold : toggle).setChecked(true);
        tg.setOnCheckedChangeListener((g, id) -> { if (id == 3610 || id == 3611) st.hold(id == 3610); });
        body.addView(tg);

        slider(c, body, "Sensitivity", GyroValues.SENS_NAMES, st.sens(), "Slower", "Faster", i -> st.sens(i));
        slider(c, body, "Deadzone", GyroValues.DEAD_NAMES, st.dead(), "Small", "Large", i -> st.dead(i));
        slider(c, body, "Smoothing", GyroValues.SMOOTH_NAMES, st.smooth(), "Raw", "Smooth", i -> st.smooth(i));
        slider(c, body, "Minimum output", GyroValues.MIN_NAMES, st.min(), "Off", "Larger", i -> st.min(i));
        slider(c, body, "Response curve", GyroValues.CURVE_NAMES, st.curve(), "Responsive", "Linear", i -> st.curve(i));
        slider(c, body, "Vertical ratio", GyroValues.YRATIO_NAMES, st.yratio(), "Lower", "Higher", i -> st.yratio(i));

        CheckBox ix = new CheckBox(c); ix.setText("Invert X"); ix.setChecked(st.invx()); ix.setOnCheckedChangeListener((b, v) -> st.invx(v)); body.addView(ix);
        CheckBox iy = new CheckBox(c); iy.setText("Invert Y"); iy.setChecked(st.invy()); iy.setOnCheckedChangeListener((b, v) -> st.invy(v)); body.addView(iy);
        body.addView(Ui.small(c, NOTE));

        Runnable sync = () -> body.setVisibility(master.isChecked() ? android.view.View.VISIBLE : android.view.View.GONE);
        master.setOnCheckedChangeListener((b, v) -> { st.on(v); sync.run(); });
        sync.run();
    }

    private static void slider(Context c, LinearLayout box, String label, String[] names, int index, String left, String right, IntConsumer onChange) {
        TextView head = new TextView(c);
        box.addView(head);
        box.addView(StepSlider.view(c, label, names, index, left, right, head::setText, onChange));
    }
}
