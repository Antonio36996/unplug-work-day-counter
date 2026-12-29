// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
package io.github.antonio36996.unplug;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Shader;
import android.graphics.Typeface;

import org.json.JSONException;
import org.json.JSONObject;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/** Draws the widgets with the pieces of rack.js. What to draw was worked out by widgets.js. */
final class WidgetArt {
    static final int BAR = 0;
    static final int WEEK = 1;
    static final int PORT = 2;
    /** Size in which each one is drawn, before it grows or shrinks to its place. */
    private static final float[][] SIZE = {{358, 98}, {358, 178}, {171, 178}};

    private static final int WHITE = 0xffffffff;
    private static final int INK = 0xff161616;
    private static final int HOLE = 0xff08090a;
    private static final int LED = 0xff3ddc78;
    private static final int LED_OFF = 0xff4c5453;
    private static final int DIM = 0xffb4bcb9;
    private static final int NOTE = 0xffaeb7b4;
    private static final int OVER = 0xffff8d72;

    private final JSONObject data;
    private final JSONObject colors;
    private final LocalDate today;
    private final int index; // of today in the data
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private Canvas canvas;

    WidgetArt(JSONObject data, String look, LocalDate today, Typeface font) throws JSONException {
        this.data = data;
        this.today = today;
        colors = data.getJSONObject("looks").getJSONObject(look);
        index = (int) ChronoUnit.DAYS.between(LocalDate.parse(data.getString("from")), today);
        if (index < 0 || index >= data.getString("port").length()) throw new JSONException("out of date");
        paint.setTypeface(font);
    }

    /** What it says, for screen readers. */
    String spoken() throws JSONException {
        JSONObject year = year();
        String text = year.getString("title") + ". ";
        for (String key : new String[] {"working", "natural"}) text += (word(year, key, 0) + " " + year.getInt(key) + " " + word(year, key, 1)).trim() + ". ";
        return text + note();
    }

    void draw(Canvas canvas, int kind, float width, float height, float radius) throws JSONException {
        this.canvas = canvas;
        paint.setShader(new LinearGradient(0, 0, 0, height, new int[] {color("unit-edge"), color("unit-top"), color("unit")},
                new float[] {0, .05f, 1}, Shader.TileMode.CLAMP));
        fill(WHITE);
        canvas.drawRoundRect(0, 0, width, height, radius, radius, paint);
        paint.setShader(null);

        float scale = Math.min(width / SIZE[kind][0], height / SIZE[kind][1]);
        canvas.translate((width - SIZE[kind][0] * scale) / 2, (height - SIZE[kind][1] * scale) / 2);
        canvas.scale(scale, scale);
        if (kind == BAR) bar();
        else if (kind == WEEK) week();
        else port();
    }

    private void bar() throws JSONException {
        JSONObject year = year();
        paint.setLetterSpacing(.12f);
        float title = text(year.getString("title"), 18, 24, 13, 0xffdfe4e2, Paint.Align.LEFT, 200);
        paint.setLetterSpacing(0);
        text(note(), 340, 24, 12, NOTE, Paint.Align.RIGHT, 310 - title);
        round(14, 33, 330, 26, 3, HOLE);
        frame(14, 33, 330, 26, 3, 1, 0xff4c5558);
        String leds = year.getString("leds");
        float pitch = 324f / leds.length();
        float gap = Math.min(1.6f, pitch * .2f);
        for (int i = 0; i < leds.length(); i++) {
            char led = leds.charAt(i);
            int paper = color("paper") & 0xffffff;
            round(17 + i * pitch, 36, pitch - gap, 20, 1, paper | (led == 'w' ? 0xff : led == 'n' ? 0x61 : 0x14) << 24);
            if (led == 'o') frame(17.6f + i * pitch, 36.6f, pitch - gap - 1.2f, 18.8f, 1, 1.2f, color("paper"));
        }
        counters(18, 340, 86, 24);
    }

    private void week() throws JSONException {
        LocalDate monday = today.with(DayOfWeek.MONDAY);
        int first = index - today.getDayOfWeek().getValue() + 1;
        String ports = data.getString("port");
        int cables = 0;
        for (int i = 0; i < 7; i++) if (ports.charAt(first + i) == '1') cables++;
        float step = Math.min(5, 24f / Math.max(1, cables - 1));
        for (int i = 0, lane = cables; i < 7; i++) { // the first one runs lowest, so that no two cross
            if (ports.charAt(first + i) == '1') wire(44 + i * 45, 67, 83 + --lane * step, Math.min(3.7f, step * .75f), monday.plusDays(i));
        }
        for (int i = 0; i < 7; i++) {
            LocalDate date = monday.plusDays(i);
            float x = 44 + i * 45;
            text(data.getString("week").substring(i, i + 1), x, 20, 11.5f, date.equals(today) ? WHITE : NOTE, Paint.Align.CENTER, 30);
            socket(x, 27, date, first + i);
        }
        fill(0x80000000);
        canvas.drawRect(-2000, 113, 2000, 114, paint);
        fill(0x12ffffff);
        canvas.drawRect(-2000, 114, 2000, 115, paint);
        counters(20, 338, 152, 29);
        text(note(), 179, 169, 11.5f, NOTE, Paint.Align.CENTER, 320);
    }

    private void port() throws JSONException {
        canvas.save();
        canvas.translate(3, 12);
        canvas.scale(2.05f, 2.05f);
        if (data.getString("port").charAt(index) == '1') wire(22, 44, 61, 3.7f, today);
        socket(22, 4, today, index);
        canvas.restore();
        JSONObject year = year();
        int working = year.getInt("working");
        int natural = year.getInt("natural");
        String before = word(year, "natural", 0); // said once for both numbers; not every language has it
        float y = before.isEmpty() ? 0 : 9;
        text(before, 155, 27, 11.5f, color("paper"), Paint.Align.RIGHT, 72);
        text(String.valueOf(working), 155, 48 + y, y > 0 ? 34 : 40, working < 0 ? OVER : color("paper"), Paint.Align.RIGHT, 72);
        text(word(year, "working", 1), 155, 63 + y, 11.5f, color("paper"), Paint.Align.RIGHT, 72);
        text(String.valueOf(natural), 155, 94 + y, 24, natural < 0 ? OVER : DIM, Paint.Align.RIGHT, 72);
        text(word(year, "natural", 1), 155, 108 + y, 11.5f, DIM, Paint.Align.RIGHT, 72);
        text(note(), 85.5f, 162, 12, 0xffdfe4e2, Paint.Align.CENTER, 147);
    }

    /* ---------- pieces ---------- */

    /** "9 working left" and "10 calendar left", with their numbers set large, as in the app. */
    private void counters(float left, float right, float y, float size) throws JSONException {
        phrase("working", left, right, y, size, color("paper"), true);
        phrase("natural", left, right, y, size, DIM, false);
    }

    private void phrase(String key, float left, float right, float y, float size, int color, boolean atLeft) throws JSONException {
        String[] parts = {word(year(), key, 0), String.valueOf(year().getInt(key)), word(year(), key, 1)};
        float[] sizes = {13, size, 13};
        float[] widths = new float[3];
        float total = -5;
        for (int i = 0; i < 3; i++) {
            paint.setTextSize(sizes[i]);
            widths[i] = parts[i].isEmpty() ? 0 : paint.measureText(parts[i]) + 5;
            total += widths[i];
        }
        float shrink = Math.min(1, (right - left - 14) / 2 / total); // each one has half of the width
        float x = atLeft ? left : right - total * shrink;
        for (int i = 0; i < 3; i++) {
            if (widths[i] == 0) continue;
            text(parts[i], x, y, sizes[i] * shrink, i == 1 && parts[1].startsWith("-") ? OVER : color, Paint.Align.LEFT, 400);
            x += widths[i] * shrink;
        }
    }

    /** What goes before (0) or after (1) a number. */
    private static String word(JSONObject year, String key, int side) throws JSONException {
        return year.getJSONArray(key + "Words").getString(side);
    }

    /** Label, port, link lights and plug of a day. `y` is the top of the label. */
    private void socket(float x, float y, LocalDate date, int i) throws JSONException {
        char kind = data.getString("port").charAt(i);
        char label = data.getString("label").charAt(i);
        String day = String.valueOf(date.getDayOfMonth());
        if (label == '0') {
            round(x - 13, y + 1, 26, 13, 1, color("panel"));
            frame(x - 13, y + 1, 26, 13, 1, 2, color("paper"));
            text(day, x, y + 12.3f, 13, color("paper"), Paint.Align.CENTER, 24);
        } else {
            round(x - 14, y, 28, 15, 1, color(label == 'r' ? "rest" : label == 'h' ? "paper" : "tab"));
            if (label == 'h') for (float dx : new float[] {-13.4f, -10.4f, 7.4f, 10.4f}) {
                Path stripe = new Path();
                stripe.moveTo(x + dx, y + 15);
                stripe.lineTo(x + dx + 1.4f, y);
                stripe.lineTo(x + dx + 3, y);
                stripe.lineTo(x + dx + 1.6f, y + 15);
                stripe.close();
                fill(INK);
                canvas.drawPath(stripe, paint);
            }
            text(day, x, y + 12.3f, label == 'h' ? 12 : 13, label == 'r' ? color("rest-ink") : label == 'h' ? INK : color("tab-ink"), Paint.Align.CENTER, 26);
        }
        float top = y + 18;
        round(x - 15, top, 30, 28, 1, kind == '0' ? 0xffdfe3e1 : color(kind == 'r' ? "port-rest" : "port"));
        fill(HOLE);
        canvas.drawRect(x - 11.5f, top + 9, x + 11.5f, top + 25, paint);
        canvas.drawRect(x - 5.5f, top + 4, x + 5.5f, top + 10, paint);
        fill(0xffd9b13b);
        for (int pin = 0; pin < 6; pin++) canvas.drawRect(x - 8.1f + pin * 3, top + 18, x - 6.9f + pin * 3, top + 25, paint);
        fill(kind == '1' || date.equals(today) ? LED : LED_OFF);
        canvas.drawCircle(x - 11, top + 4, 2, paint);
        canvas.drawCircle(x + 11, top + 4, 2, paint);
        if (data.getString("framed").charAt(i) == '1') frame(x - 16.5f, y - 2.5f, 33, 51, 3, 2, WHITE);
        if (kind != '1') return;
        round(x - 9, top + 6, 18, 20, 2.5f, month(date));
        fill(0x73ffffff);
        canvas.drawRect(x - 4.5f, top + 6, x + 4.5f, top + 13, paint);
        fill(0x4d000000);
        canvas.drawRect(x - 6, top + 17, x + 6, top + 18.6f, paint);
        canvas.drawRect(x - 6, top + 21, x + 6, top + 22.6f, paint);
    }

    /** A cable that goes down from a plug, turns and leaves by the right edge. */
    private void wire(float x, float from, float turn, float width, LocalDate date) throws JSONException {
        Path path = new Path();
        path.moveTo(x, from);
        path.lineTo(x, turn - 5);
        path.quadTo(x, turn, x + 5, turn);
        path.lineTo(2000, turn);
        stroke(0xff07090a, width + 1.5f);
        canvas.drawPath(path, paint);
        stroke(month(date), width);
        canvas.drawPath(path, paint);
        canvas.save();
        canvas.translate(-.6f, -.7f);
        stroke(0x73ffffff, width / 4);
        canvas.drawPath(path, paint);
        canvas.restore();
    }

    private void round(float x, float y, float w, float h, float r, int color) {
        fill(color);
        canvas.drawRoundRect(x, y, x + w, y + h, r, r, paint);
    }

    private void frame(float x, float y, float w, float h, float r, float line, int color) {
        stroke(color, line);
        canvas.drawRoundRect(x, y, x + w, y + h, r, r, paint);
    }

    /** Returns the width it takes. Long texts shrink to fit. */
    private float text(String text, float x, float y, float size, int color, Paint.Align align, float room) {
        fill(color);
        paint.setTextAlign(align);
        paint.setTextSize(size);
        float width = paint.measureText(text);
        if (width > room) paint.setTextSize(size * room / width);
        canvas.drawText(text, x, y, paint);
        return Math.min(width, room);
    }

    private void fill(int color) {
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(color);
    }

    private void stroke(int color, float width) {
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(width);
        paint.setColor(color);
    }

    private int color(String name) throws JSONException {
        return Color.parseColor(colors.getString(name));
    }

    private int month(LocalDate date) throws JSONException {
        return Color.parseColor(data.getJSONArray("months").getString(date.getMonthValue() - 1));
    }

    private JSONObject year() throws JSONException {
        return data.getJSONObject("years").getJSONObject(String.valueOf(today.getYear()));
    }

    private String note() throws JSONException {
        return data.getJSONArray("notes").getString(index);
    }
}
