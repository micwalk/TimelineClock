package com.micwalk.timelineclock;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.text.InputType;
import android.util.Log;
import android.util.TypedValue;
import android.view.View;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.getcapacitor.CapConfig;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.function.Consumer;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * TC Preview only (BuildConfig.PREVIEW): which site the app loads. The choice (a pull
 * request's Netlify deploy preview, typed as its PR number) is saved, and the bundled
 * Capacitor config is loaded with server.url swapped for it, so nothing about a PR is baked
 * into the APK. The real app always loads the live site.
 */
final class SiteChoice {

    /** "Change preview" (the app icon's long-press shortcut) opens the chooser with this action. */
    static final String ACTION_CHOOSE = "com.micwalk.timelineclock.CHOOSE_SITE";

    private static final String TAG = "SiteChoice";
    private static final String PREFS = "site_choice";
    private static final String KEY_URL = "url";
    private static final String CONFIG_FILE = "capacitor.config.json";

    private SiteChoice() {}

    /** The saved address, or null before the first choice. */
    static String saved(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_URL, null);
    }

    private static void save(Context context, String url) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_URL, url).apply();
    }

    /** The bundled config (capacitor.config.json), or null if it can't be read. */
    private static JSONObject bundledConfig(Context context) {
        try (InputStream in = context.getAssets().open(CONFIG_FILE)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return new JSONObject(out.toString(StandardCharsets.UTF_8.name()));
        } catch (IOException | JSONException e) {
            Log.e(TAG, "Could not read the bundled config", e);
            return null;
        }
    }

    /** The live site's address (server.url in the bundled config). */
    static String liveUrl(Context context) {
        JSONObject config = bundledConfig(context);
        JSONObject server = config == null ? null : config.optJSONObject("server");
        return server == null ? null : server.optString("url", null);
    }

    /**
     * The bundled config with server.url set to `url`, written to the app's files and loaded
     * from there. Null if anything fails (the app then loads the live site).
     */
    static CapConfig configFor(Context context, String url) {
        try {
            JSONObject config = bundledConfig(context);
            if (config == null) return null;
            JSONObject server = config.optJSONObject("server");
            if (server == null) {
                server = new JSONObject();
                config.put("server", server);
            }
            server.put("url", url);
            File dir = new File(context.getFilesDir(), "site-choice");
            if (!dir.isDirectory() && !dir.mkdirs()) return null;
            try (OutputStream out = new FileOutputStream(new File(dir, CONFIG_FILE))) {
                out.write(config.toString().getBytes(StandardCharsets.UTF_8));
            }
            return CapConfig.loadFromFile(context, dir.getAbsolutePath());
        } catch (IOException | JSONException | RuntimeException e) {
            Log.e(TAG, "Could not build the config for " + url, e);
            return null;
        }
    }

    /** Long-press the app icon › "Change preview". */
    static void addShortcut(Context context) {
        try {
            Intent intent = new Intent(context, MainActivity.class).setAction(ACTION_CHOOSE);
            ShortcutInfoCompat shortcut = new ShortcutInfoCompat.Builder(context, "choose-site")
                .setShortLabel("Change preview")
                .setLongLabel("Load another pull request's preview")
                .setIcon(IconCompat.createWithResource(context, R.mipmap.ic_launcher))
                .setIntent(intent)
                .build();
            ShortcutManagerCompat.pushDynamicShortcut(context, shortcut);
        } catch (RuntimeException e) {
            Log.w(TAG, "Could not add the Change preview shortcut", e);
        }
    }

    /**
     * Asks which preview to load. `onChosen` gets the new address after it is saved;
     * `onClosed` runs when the dialog goes away either way.
     */
    static void showChooser(Activity activity, Consumer<String> onChosen, Runnable onClosed) {
        String live = liveUrl(activity);
        String current = saved(activity);

        EditText input = new EditText(activity);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("PR number, e.g. 6");
        input.setText(SiteAddress.editable(current, live));
        input.setSelectAllOnFocus(true);

        float density = activity.getResources().getDisplayMetrics().density;
        int pad = Math.round(20 * density);
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setPadding(pad, pad / 2, pad, 0);
        column.addView(input);
        // The open pull requests, filled in once GitHub answers: a tap opens one.
        TextView heading = new TextView(activity);
        heading.setText("Open pull requests");
        heading.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        heading.setPadding(0, pad / 2, 0, pad / 4);
        heading.setAlpha(0.7f);
        column.addView(heading);
        TextView status = new TextView(activity);
        status.setText("Loading…");
        status.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        status.setAlpha(0.7f);
        column.addView(status);
        LinearLayout rows = new LinearLayout(activity);
        rows.setOrientation(LinearLayout.VERTICAL);
        column.addView(rows);
        ScrollView box = new ScrollView(activity);
        box.addView(column);

        String now = current == null ? "Nothing chosen yet: showing the live site." : "Now showing " + SiteAddress.describe(current, live) + ".";
        AlertDialog dialog = new AlertDialog.Builder(activity)
            .setTitle("Which preview?")
            .setMessage(
                now +
                "\n\nPick an open pull request, or type its number to load its Netlify deploy preview (or paste a preview address). " +
                "To change it later: Settings › Change preview, or long-press the app icon › Change preview."
            )
            .setView(box)
            .setPositiveButton("Open", null)
            .setNeutralButton("Live site", null)
            .setNegativeButton("Cancel", null)
            .create();
        loadPulls(activity, dialog, status, rows, current, live, onChosen);
        dialog.setOnDismissListener(d -> onClosed.run());
        dialog.setOnShowListener(d -> {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                String url = SiteAddress.parse(input.getText().toString(), live);
                if (url == null) {
                    Toast.makeText(activity, "Type a PR number, or a timelineclockapp preview address", Toast.LENGTH_LONG).show();
                    return;
                }
                choose(activity, dialog, url, onChosen);
            });
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v -> {
                if (live != null) choose(activity, dialog, live, onChosen);
            });
        });
        dialog.show();
    }

    /** Lists the open pull requests under the box once GitHub answers (off the main thread). */
    private static void loadPulls(Activity activity, AlertDialog dialog, TextView status, LinearLayout rows, String current, String live, Consumer<String> onChosen) {
        String showing = SiteAddress.describe(current, live);
        new Thread(() -> {
            List<OpenPulls.Pull> pulls;
            try {
                pulls = OpenPulls.fetch();
            } catch (IOException | JSONException | RuntimeException e) {
                Log.w(TAG, "Could not list the open pull requests", e);
                pulls = null;
            }
            List<OpenPulls.Pull> found = pulls;
            activity.runOnUiThread(() -> {
                if (activity.isFinishing() || activity.isDestroyed()) return;
                if (found == null) { status.setText("Couldn’t load the list: type the number instead."); return; }
                if (found.isEmpty()) { status.setText("None open."); return; }
                status.setVisibility(View.GONE);
                TypedValue ripple = new TypedValue();
                activity.getTheme().resolveAttribute(android.R.attr.selectableItemBackground, ripple, true);
                int vpad = Math.round(10 * activity.getResources().getDisplayMetrics().density);
                for (int i = 0; i < found.size(); i++) {
                    OpenPulls.Pull pull = found.get(i);
                    TextView row = new TextView(activity);
                    row.setText(OpenPulls.label(pull, i == 0, showing.equals("PR " + pull.number)));
                    row.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
                    row.setPadding(0, vpad, 0, vpad);
                    row.setBackgroundResource(ripple.resourceId);
                    row.setOnClickListener(v -> {
                        String url = SiteAddress.parse(String.valueOf(pull.number), live);
                        if (url != null) choose(activity, dialog, url, onChosen);
                    });
                    rows.addView(row);
                }
            });
        }, "open-pulls").start();
    }

    private static void choose(Activity activity, AlertDialog dialog, String url, Consumer<String> onChosen) {
        save(activity, url);
        dialog.dismiss();
        onChosen.accept(url);
    }
}
