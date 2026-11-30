package dev.peanuts.ui;

import android.content.Context;
import android.graphics.Rect;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;

/**
 * The one-row Home's strip of covers: the focused cover sits in the middle, and a drag or a fling ends on a cover, which takes the focus. Every cell of the
 * strip is cellPx wide with gapPx after it; the strip is padded so that the first and the last cell can reach the middle.
 */
final class CoverRow extends HorizontalScrollView {
    private final LinearLayout strip;
    private final int cellPx, pitch, padY;
    private boolean down, dragged;
    private final Runnable settle = this::settle;

    CoverRow(Context c, LinearLayout strip, int cellPx, int gapPx, int padY) {
        super(c);
        this.strip = strip; this.cellPx = cellPx; this.pitch = cellPx + gapPx; this.padY = padY;
        setHorizontalScrollBarEnabled(false);
        setClipChildren(false);
        strip.setClipChildren(false);
        strip.setClipToPadding(false);
        addView(strip);
    }

    @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        super.onSizeChanged(w, h, oldW, oldH);
        if (w == oldW) return;
        int side = Math.max(0, (w - cellPx) / 2);
        post(() -> {   // a padding set during the layout pass would not be laid out
            strip.setPadding(side, padY, side - (pitch - cellPx), padY);   // the last cell brings its own gap
            View f = strip.findFocus();
            for (int i = 0; f != null && i < strip.getChildCount(); i++) if (((ViewGroup) strip.getChildAt(i)).getFocusedChild() != null) { int x = i * pitch; post(() -> scrollTo(x, 0)); }
        });
    }

    /** A cover that takes the focus (D-pad, a tap) comes to the middle, not only into view */
    @Override protected int computeScrollDeltaToGetChildRectOnScreen(Rect r) { return r.centerX() - (getScrollX() + getWidth() / 2); }

    @Override public boolean dispatchTouchEvent(MotionEvent e) {
        int act = e.getActionMasked();
        if (act == MotionEvent.ACTION_DOWN) { down = true; dragged = false; removeCallbacks(settle); }
        else if (act == MotionEvent.ACTION_UP || act == MotionEvent.ACTION_CANCEL) { down = false; if (dragged) later(); }
        return super.dispatchTouchEvent(e);
    }

    @Override public boolean onTouchEvent(MotionEvent e) {
        if (e.getActionMasked() == MotionEvent.ACTION_MOVE) dragged = true;   // here only once the strip, not a cover, has the gesture
        return super.onTouchEvent(e);
    }

    @Override protected void onScrollChanged(int x, int y, int oldX, int oldY) {
        super.onScrollChanged(x, y, oldX, oldY);
        if (dragged && !down) later();   // a fling is still running
    }

    private void later() { removeCallbacks(settle); postDelayed(settle, 120); }

    private void settle() {
        dragged = false;
        int i = Math.max(0, Math.min(strip.getChildCount() - 1, (getScrollX() + pitch / 2) / pitch));
        View cell = strip.getChildAt(i);
        if (cell instanceof ViewGroup) ((ViewGroup) cell).getChildAt(0).requestFocus();   // the cell's first child is the cover
        smoothScrollTo(i * pitch, 0);
    }
}
