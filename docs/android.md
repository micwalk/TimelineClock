# The Android app

Timeline Clock as an Android app, for one reason: **timers and alarms ring when the app is
closed or the phone is asleep.** The web app (PWA) can't do that: Android freezes a web page
in the background, and no web feature can wake it at a set time.

The Android app is a thin shell around the live site (`https://timelineclockapp.netlify.app`).
It stays on that address although the public one is now `https://timelineclock.app`: the
app's data lives in that origin's storage, and deploy previews only exist under
`netlify.app` (SiteAddress.java). Switching needs a data migration first, and that address
must keep serving rather than redirect. Web changes reach it by themselves, like PWA updates. You install the app again only when
its native part changes; [CHANGELOG.md](../CHANGELOG.md) says when.

What it adds:

- **Ringing alarms** for every alarmed instant (timers and bells), exact to the second, with
  the app closed, the phone asleep, or after a restart. The notification shows its name
  ("5m timer") and how long it has been ringing, counting up ("0:42", also in the status-bar
  chip), and rings on the **alarm volume** until you tap **Dismiss** or **Snooze 5 min** on it (they work from the lock
  screen; swiping it away dismisses it) or the ring time in Settings runs out. A todo's has **Done**
  too: one for each of two choices (then Dismiss is a swipe), else a plain one and the app asks
  which. A repeating todo's Snooze is its own length, and one on Auto snooze rings again until done, out of its quiet hours, app closed or not. Tapping the
  notification itself opens the app, and it rings on there until answered or muted. Another app's
  notification sounds over it and it rings on; in a call it rings low. Answers given
  there reach the app the next time it runs.
  Repeats are sent 14 days ahead; one every N minutes or hours sends its next 12 (Android allows
  the app 64 alarms in all), so left closed long enough it goes quiet until the app runs again.
  Chimes (Glass, Clock strike) are their own channels, "Chime 1" and "Chime 2", sounding once.
  A todo's chime has a ringing todo's buttons (Done, Dismiss, Snooze) and keeps its notification until answered.
- **Live notifications**: a running timer counts down, and a running stopwatch counts up, on
  the lock screen and in the notification shade. At zero a timer's countdown turns into its
  ringing alarm.
- All of them are **Live Updates**: pinned at the top of the lock screen and the shade, always
  expanded, and shown as a chip in the status bar (a timer's chip counts down). On Android
  17 the time is the notification's big main value; on Android 16 it is the smaller timer in
  the notification's header (and the chip).
- Tapping a notification opens the app at what it is about: the stopwatch's run, a running
  timer's span, or an alarm's overtime.
- With the app open, the alarm rings without a pop-up over the app, which shows its own
  ringing panel (the notification is still in the shade); the panel's Dismiss / Snooze /
  Silence stop it. Snooze goes to the snooze's span, which stays on the timeline.

It needs **Android 16 or newer** (it was made for a Pixel 10). It isn't on the Play Store;
you install it from this repository's
[Releases](https://github.com/micwalk/TimelineClock/releases) page ("sideloading").

---

## One-time setup: the signing key (owner only, before the first release)

Android only installs an update over an app if both are signed with the **same key**.
Otherwise you would have to uninstall first, **which deletes the app's data**. So every
release is signed with one key that you keep. The repository is public, so the key is
**never** committed: it lives in GitHub's encrypted repository secrets, which only the
build can read. Until the secrets exist, builds come out unsigned (they can't be installed
at all), and no release is made.

You do this once, on a computer.

### 1. Make the key

You need `keytool`, which comes with Java (any JDK, or Android Studio). In a terminal, in a
folder that is **not** inside the repository:

```sh
keytool -genkeypair -v -storetype PKCS12 -keystore timelineclock-release.jks \
  -alias timelineclock -keyalg RSA -keysize 4096 -validity 36500 \
  -dname "CN=Timeline Clock"
```

It asks for a password twice. Pick a strong one and save it in your password manager.

### 2. Back it up (optional, but easy now)

GitHub never shows a secret again, so the secrets are not a backup. You don't need the file
day to day either: every build signs with the secret for as long as it exists. A backup only
matters if the secret is ever lost (deleted, or the repository moved). So, if it's handy, save
`timelineclock-release.jks` **and** its password in a password manager that takes files; if
not, delete the file once the secrets are in. Without a backup, losing the secret costs a new
key and a reinstall, not your data (see "If you ever lose the key").

Use a password made just for this key (a password manager can generate one), not one you use
anywhere else. To check you typed it right, copy it from the password manager and run
`keytool -list -keystore timelineclock-release.jks -storepass "$(pbpaste)"` (macOS): it lists
the `timelineclock` entry, or says the password was incorrect.

### 3. Add the four secrets to GitHub

On github.com: the repository › **Settings** › **Secrets and variables** › **Actions** ›
**New repository secret**. Add:

| Name | Value |
|------|-------|
| `ANDROID_KEYSTORE_BASE64` | the key file as base64 text (below) |
| `ANDROID_KEYSTORE_PASSWORD` | the password you chose |
| `ANDROID_KEY_ALIAS` | `timelineclock` |
| `ANDROID_KEY_PASSWORD` | the same password (a PKCS12 key uses the store's password) |

To get the base64 text and copy it to the clipboard:

- macOS: `base64 -i timelineclock-release.jks | pbcopy`
- Linux: `base64 -w0 timelineclock-release.jks | xclip -selection clipboard` (or print it
  without `| xclip ...` and copy it)
- Windows (PowerShell):
  `[Convert]::ToBase64String([IO.File]::ReadAllBytes("timelineclock-release.jks")) | Set-Clipboard`

Or, with the GitHub CLI: `base64 -w0 timelineclock-release.jks | gh secret set ANDROID_KEYSTORE_BASE64 -R micwalk/TimelineClock`
(and `gh secret set` for the other three; it prompts for the value).

Never paste these values into an issue, a pull request, a commit or a chat that others can read.

### 4. Make the first release

Releases are made by the **Android app** workflow on `main`: whenever `main` has a version
(in `package.json`) that has no release yet, it builds the app, signs it and publishes
release `v<version>` with the APK attached.

- If the secrets were in place before the change reached `main`, the release appears by
  itself a few minutes after the merge.
- If you add them later, the release step fails with "built without the signing secrets".
  Then go to **Actions** › **Android app** › **Run workflow** (branch `main`) and it builds
  and releases again, signed.

**Order matters on the first install:** the app runs whatever Netlify serves from `main`.
Merge the pull request, wait until Netlify has deployed it, then install the app.

---

## Install it (on the phone)

1. On the phone, open **https://github.com/micwalk/TimelineClock/releases/latest** in Chrome.
2. Under **Assets**, tap `timeline-clock-<version>.apk`. Chrome may warn that this type of
   file can harm your device: tap **Download anyway**.
3. Tap **Open** on the download notice (or open **Files** › **Downloads** and tap the file).
4. The first time, Android says it isn't allowed to install unknown apps from this source:
   tap **Settings**, turn on **Allow from this source**, and go back.
5. Tap **Install**. Google Play Protect may say the app is from an unknown developer or ask
   to scan it: let it scan, and if it still warns, choose **More details** › **Install anyway**.
6. Open **TimelineClock**. When Android asks whether it may send notifications, tap **Allow**.

You can turn **Allow from this source** off again afterwards; turn it back on when you
install an update.

Google is rolling out developer verification for sideloaded apps (in a few countries first,
from September 2026). If your phone ever refuses the install because the developer isn't
verified, the app itself is fine: installing over USB with `adb install` still works, or ask
an agent to look at the current options.

## Check that it's set up

In the app, open **Settings** (the gear). At the bottom:

- The version line shows **"Web 0.1.0 · Android app 0.1.0"** (with the current numbers). If
  it shows only "Version …", the page isn't talking to the Android app: close the app fully
  (swipe it away in Recents) and open it again.
- Below it, the Android version ("Android 16"), then a checklist: **Notifications**, **Alarm sound**, **Exact alarms**, **Live
  Updates**, each with ✓. Anything with ✗ says what to turn on:
  - Notifications: Android **Settings** › **Apps** › **TimelineClock** › **Notifications** ›
    allow.
  - Alarm sound: same screen, the **Alarm tone 1** to **Alarm tone 4** categories must be on.
    Each is one of the alarm sounds: tap one to pick any sound for it (a ringtone, or a file of
    your own). Settings › Alarms › Sounds in the app lists them, with **Change…** to get there.
  - Exact alarms: **Settings** › **Apps** › **TimelineClock** › **Alarms & reminders** (this
    is normally allowed automatically).
  - Live Updates: the app's **Notifications** screen, **Live updates** on. Without it, the
    timer, stopwatch and ringing alarm are ordinary notifications: no status-bar chip, and
    not pinned at the top of the lock screen.

Optional, if alarms ever come late: **Settings** › **Apps** › **TimelineClock** › **App
battery usage** › **Unrestricted**.

## Bring your data over from the browser app

The Android app keeps its own data, separate from the web app installed from Chrome (each
has its own storage). Move it once:

1. In the **web app** (Chrome): **Settings** › **Data** › **Export**. This saves a `.json`
   backup file.
2. In the **Android app**: **Settings** › **Data** › **Import**, pick that file, choose what
   to bring (settings, data, or both) and whether to combine it with what's there or
   replace it.

After that, use the Android app for timers and alarms; the browser app won't know about
anything you add in the Android app (and vice versa).

## Try it

1. Start a **1m** timer (Timer button › 1m). A notification appears counting down.
2. Lock the phone, or switch to another app, and wait.
3. At zero it turns into the ringing alarm, on the lock screen too: the time past zero
   counting on ("−0:05"), on the alarm volume. Tap **Snooze 5 min** (it counts down again) or
   **Dismiss**. Or tap the notification itself: the app opens at the timer's overtime, still
   ringing, and its own Dismiss stops it.
4. Start the **Stopwatch**: a notification counts up until you **Stop** or **Reset**.

Try one alarm with the phone on vibrate or silent, to see how your phone handles the sound.

### Todo widgets

Long-press the home screen › Widgets › TimelineClock:
- **Add todo** (1×1, just a ＋; wider it reads “＋ Add todo”): a tap opens a small box; type, or tap the keyboard's mic and say it
  ("buy milk tomorrow at three then call mom for twenty minutes"). **Add** opens the app on
  the Todos tab, showing each todo it read; tap **Add N todos** there.
- **Todos** (3×3, resizable): your todos, filtered by what you pick when you place it (and
  later from its ⚙): Now, Scheduled, Unscheduled, Done today, and how far ahead scheduled ones
  reach (Today, 3 days, 7 days, All). A row's box ticks it done (the app records it at that
  time the next time it opens). Ticking also stops that todo's alarm if it is ringing, takes down
  its notifications, chimes included, and keeps its later alarms from ringing, all without
  opening the app (each native alarm carries its `todoId`: `Alarms.todoDone`). The rest of the row opens it in the app; ＋ is quick add.
  The widget shows what the app last wrote, with what was answered since on it or on a notification
  (Done and which choice, a repeat's next one, a snoozed todo's new time: `TodoWidgetFilter.answered`).

## Updates

- **Web changes** arrive by themselves, exactly like the PWA: the app picks up the new
  version and reloads when it won't get in your way (as you open it, or while it's in the
  background; never while an alarm is ringing).
- **Android app changes** come as a new release. [CHANGELOG.md](../CHANGELOG.md) says, for
  each version, whether the Android app needs installing again. To update, download the new
  APK from Releases and install it over the old one (same steps as above; Android says
  **Update**). **Your data stays.** Never uninstall to update.

How to tell the versions apart: Settings and Help show **"Web X · Android app Y"**. X is
the site the app is running (it updates by itself); Y is the installed Android app.

## If something's wrong

- **"Can't reach the site"**: the app opens offline from a copy it saves on the phone (the
  site's service worker), so it needs the internet until that copy is saved. Settings, under
  the version, says whether it is: "Opens offline: a copy is saved on this device", or "Not
  saved for offline yet". If a save failed (the network dropped, the app went to the background
  mid-download), the app tries again by itself at its next update check (when you come back to
  it, and every hour) while online. (The app's first load at startup can fail offline even with
  the copy saved; the page retries once by itself before showing this, from 0.8.1.) Tap **Retry**
  once you're online. Alarms you already set
  still ring while offline. Settings › Copy diagnostics log includes an "Offline copy:" line.
- **An alarm goes quiet when another notification arrives**: update the app (0.16.2 or later), and
  check that Settings › Apps › Timeline Clock › Notifications › **Ringing alarms** is on.
- **No alarm sound**: check the Settings checklist, the **alarm** volume, and Do Not Disturb
  (it lets alarms through by default).
- **Something froze or misbehaved**: Settings › **Copy diagnostics log** (at the bottom, under
  the checklist) copies what the app logged: alarms ringing and answered, notification taps,
  the app pausing and resuming, slow calls, stalls and page errors. Paste it into a message
  or an issue. **Clear** empties it, so the next copy shows only a fresh attempt.
- **Uninstalling deletes the app's data.** Export a backup first (Settings › Data).

### If you ever lose the key

A build signed with a new key can't install over the old app. Export your data from the app
(Settings › Data › Export), uninstall it, install the new build, and import the backup.
Then put the new key in the secrets (steps 1–3 above).

---

## Testing a pull request (TC Preview)

The real app loads the live site, built from `main`. To try a pull request on the phone
before merging, use **TC Preview**: a separate test app that loads a PR's Netlify deploy
preview instead (`https://deploy-preview-<PR number>--timelineclockapp.netlify.app`, which
Netlify builds for every pull request).

- **Get it** from the **preview** pre-release: on the phone, open
  https://github.com/micwalk/TimelineClock/releases/download/preview/timeline-clock-preview.apk
  and install it like the real app. CI publishes it for pull requests that change the native
  side, signed with the same key; each build updates that release in place, at the same link,
  and comments on the pull request with that link once it is ready. (Actions › Android app ›
  Run workflow with **preview** ticked builds one from any branch.)
- **Another release**: to publish TC Preview as a fresh release (say `preview-2`, at
  `…/releases/download/preview-2/timeline-clock-preview.apk`), type that tag in Run workflow's
  **preview_tag** for one build, or set the repository variable `TC_PREVIEW_TAG` (Settings ›
  Secrets and variables › Actions › Variables) to move every build from then on; delete the
  variable to go back to `preview`. Version tags (`v1.2.3`) are refused: they are the real
  app's releases.
- **Pick the PR**: on its first start it asks *Which preview?*. Tap one of the open pull
  requests it lists under the box (most recently updated first, marked "(latest)"; read from
  GitHub's public API, `OpenPulls.java`), or type the pull request's number (or paste a preview
  address) and tap **Open**; it remembers it. To switch, open
  Settings (it shows "Preview of PR #N") › **Change preview** (**Refresh** beside it loads the
  PR's latest deploy now, rather than at the next hourly update check), or long-press the app icon ›
  **Change preview** (`PreviewPlugin.java` opens the same dialog; the page knows it is TC Preview
  from its version, "x.y.z-preview"). If the preview can't be loaded (wrong number, or Netlify
  is still building it), it asks again. **Live site** loads the live site instead.
- It is its own app (`com.micwalk.timelineclock.preview`, version `x.y.z-preview`): it
  installs next to TimelineClock, never replaces it, and has its own data, separate for each
  preview address. Use throwaway test timers there. Its notifications and Settings checklist
  work like the real app's.
- A PR's **web** changes reach TC Preview through its deploy preview on every push; only
  **native** changes need a new build of TC Preview.
- Uninstall it when you're done; nothing else depends on it.

## For developers

- `capacitor.config.ts`: the shell (app id `com.micwalk.timelineclock`, permanent once
  installed). `server.url` is the live site; `webDir` is `android-offline/`, which holds only
  the "Can't reach the site" page. Never point `webDir` at `dist`: the app would run on a
  second origin with separate storage.
- `android/`: the native project (Capacitor 8, minSdk/targetSdk 36). Version name and code
  come from `package.json` (`versionCode` = major×10000 + minor×100 + patch). Release signing
  comes only from the `TC_SIGNING_*` environment variables (see `android/app/build.gradle`);
  without them the release APK is unsigned.
  - `MainActivity.java` creates the notification channels and registers the app's plugins.
  - `NotificationChannels.java`: the alarm sounds (#18, `src/domain/sounds.ts`) are channels:
    "Alarm tone 1" to "Alarm tone 4" (high importance, on the alarm stream, starting with
    `res/raw/tone_1.ogg`…`tone_4.ogg`) and "Chime 1" and "Chime 2" (once, on the alarm stream
    too, so they sound on vibrate at the alarm volume; their notifications are CATEGORY_ALARM, since
    Android plays a channel's alarm-stream sound only for those; `res/raw/chime.ogg`, `chime_2.ogg`).
    Channel ids are the page's sound name and a version (`channelFor`): tones `.v2`, chimes `.v3`. A
    channel holds its sound file by name (`android.resource://<pkg>/raw/tone_1`), since the resource
    numbers the first channels held move when a file is added (`chime_2` sorts before `tone_1`).
    Creating a channel carries over what the user picked on its newest older one (a sound not the
    app's own, the channel off, its vibration) and deletes the older ones. The `.ogg` files are rendered from `src/services/tones.ts` by
    `node scripts/render-tones.mjs`. The user changes a channel's sound in Android's settings for
    it (the page opens them: `AlarmsPlugin.openSoundSettings`, and reads what is set:
    `getSounds`). Those settings choose the sounds they offer by the channel's stream: alarm sounds
    for the alarm stream, so for the chimes too. For a chime the page's Change… therefore opens
    Android's sound picker itself, on the notification sounds, and `pickSound` sets the pick: an app
    can't change an existing channel's sound, so it makes the next channel (`chime.v3.1`, `.2`…:
    `ChannelIds`, unit-tested; the highest is in use), like the old one and on the alarm stream, and
    deletes the old one. A sound Android won't let the app use (it would silently put its default
    on the notification stream) leaves the chime as it was and opens the channel's settings instead.
    The chime's page in Android's own settings still offers alarm sounds. Plus "Running timers and stopwatch" (silent). The old "Alarms and timers"
    channels are deleted. Android keeps a channel's sound and importance once created, so
    changing the app's own defaults needs a new channel id.
  - `Ringer.java`: plays a ringing alarm's channel sound (looping, alarm stream; a chime once),
    so it is whatever the user picked, and low in a call. While `MainActivity` is resumed no
    ringing notification is posted (the page shows its ringing card): leaving the app while it
    rings posts them (`Alarms.appLeft`), coming back takes them down (`Alarms.appOpened`), and the
    sound goes on through both. It also plays Settings' previews.
  - `RingService.java`: a foreground service that keeps the app running while an alarm rings with
    the app closed, so Ringer can play it. Android plays one notification sound at a time, and an
    alarm sounding as its own notification (`FLAG_INSISTENT`) was cut off for good by the next one
    from any app. Its type is `systemExempted`, which Android has for apps with exact alarms to go
    on with one in the background; an alarm's wake-up may start it. Its notification is a ringing
    alarm's own (channel "Ringing alarms", quiet itself; no tag, since a service's has none), and
    it can't be cancelled while held: the service lets go of it once the alarm is answered
    (`AlarmPlan.held` picks whose, `AlarmPlan.sounding` which one plays). Killed as it rings,
    Android starts it again and it rings on. Where the service can't start, notifications are off,
    "Ringing alarms" is turned off, or the tone's channel is silent or off, the alarm is posted
    on its tone's channel and sounds by itself, as before (`NotificationChannels.canSoundItself`).
  - `InterfaceSound.java`: a todo's Done sounds, as interface sounds (the system stream), and not
    at all on silent, vibrate or Do Not Disturb. The page renders them (`src/services/pcm.ts`)
    and hands them over (`playInterfaceSound`), since a WebView plays its own audio as media,
    which all three let through.
  - A ringing alarm is kept the app's only notification: Android 16 bundles two ungrouped
    notifications of an app into one collapsed group and posts them silently, so the alarm
    would neither sound nor show Dismiss and Snooze. It is in a group of its own, chimes still
    showing are taken down, and one due while it rings is posted silently (Ringer sounds it).
    A todo's chime stays, in its own group under the alarm: its Done is there, and with the app
    closed nowhere else.
  - `NotificationViews.java`: the notifications, all Live Updates (promoted ongoing:
    `setRequestPromotedOngoing`, the `POST_PROMOTED_NOTIFICATIONS` permission). Promotion
    rules out custom layouts and colorized notifications, so Android draws the time, which
    keeps ticking while the page is frozen: on Android 17+ as `Notification.MetricStyle`'s
    big value (a timer or stopwatch `TimeDifference`, also the chip's text), else the
    header's chronometer, which goes negative past zero. The app module compiles against SDK
    37 for MetricStyle and calls it only on Android 17+.
  - Native alarms: `AlarmsPlugin.java` (sync from the page, answers back, status,
    permission), `Alarms.java` (schedule with `setAlarmClock`, ring through `RingService`,
    Dismiss / Snooze, restore after a restart or update), `AlarmReceiver.java`,
    `AlarmStore.java` (SharedPreferences), and the pure, unit-tested `AlarmPlan.java`.
    Answers given from a notification are kept until the page replays them
    (`replayAlarmActions`); until then a sync leaves those alarms alone.
    As the page starts, its own alarm check waits for them (`AlarmScheduler.answersRead`, 10 s at most):
    it would give up an alarm it had ringing as unanswered, and a Snooze of it would be lost.
    A todo's chime is over as it sounds, so its Dismiss and Snooze carry the alarm themselves
    (`EXTRA_CHIMED`); the one auto snooze would sound again names it (`againOf`) and goes too.
  - `Repeats.java` (pure, unit tested; the page's side is `src/domain/nativeRepeats.ts`, and the two
    tests share their cases): a repeating todo with the page not running. Done outside the page (a
    notification, a widget's box: `Alarms.doneOutside`) waits in the widgets' inbox
    (`TodoWidgetStore`), and the next one's alarms are set from the page's snapshot (`repeats`) under a
    key of its own, `next:<series>:<when>` (`…#<ms>` for a warning). `Repeats.next` is the page's whole
    rule (`planNext`, `makeNext`): a choice picked ahead (`says`), those put ahead by hand (`ahead`, with
    their todos: one that would come too soon moves on, and those after it), those skipped, quiet hours,
    the days it runs on. A repeat counted in days looks its next one up by the day it is done (`turns`,
    worked out by the page two weeks ahead; past them, as long after). When the page runs it takes the ✓
    in, makes the real one at the same time, and the next sync drops the app's. A `nag` answer (rang
    unanswered, rings again at `at`) replays as `act.nagElsewhere`.
  - `Handed.java` (pure, unit tested; the page's side is `src/services/native/handled.ts`): what the page
    saves reaches the disk up to a few seconds later, so an answer it has just taken in is lost when the
    app is killed then. Each answer has a key; the page keeps the keys it took in with its data
    (`timeline.outside.v1`) and says which it has when it asks for more. The app keeps what it handed
    over until it has started anew and the page still has it, and hands over again what it lost.
  - `Diag.java`: the diagnostics log (300 lines in SharedPreferences) and a main-thread
    watchdog; the page adds its own lines (`src/services/native/diagLog.ts`) and Settings
    copies both (`AlarmsPlugin.getLog`). `AlarmReceiver` does its work off the main thread
    (`goAsync`), and messages to the page go out from the plugin thread.
  - `LiveNotificationsPlugin.java`: the running timer / stopwatch notifications, and taps on
    any of the app's notifications (including the tap that started the app). A tap on a
    ringing alarm opens the app, which takes it over still sounding (`Alarms.appOpened`); only
    Silence in the app quiets it unanswered (`Alarms.silence`, every ringing alarm).
  - Todo widgets (docs/prd_todo_import_widgets.md): `QuickAddWidget` and `QuickAddActivity`
    (the box; its text waits in `TodoWidgetStore` and the app opens), `TodoListWidget` (a
    `RemoteCollectionItems` list, redrawn on each snapshot and every 30 minutes), its settings
    `TodoWidgetConfigActivity`, the pure, unit-tested `TodoWidgetFilter` (which rows, and how
    each reads), and `TodoWidgetActionActivity` (a row's tap: an invisible activity, so it may
    open the app). `TodoWidgetPlugin` takes the page's snapshot (`src/domain/todoWidget.ts`,
    `services/native/todoWidgetSync.ts`) and hands over what the widgets asked for (quick-add
    text, ticks, a todo to open) when the page starts or comes back.
  - `FilesPlugin.java`: saving a file (a backup export). The WebView ignores download links,
    so `services/fileTransfer.saveText` hands the text to `Files.save`, which opens Android's
    "Save to…" picker (`ACTION_CREATE_DOCUMENT`, no storage permission) and writes it there.
    The text waits in `no_backup/pending-save` while the picker is open, not in the call:
    Capacitor keeps a call's data in the activity's saved state (twice), and a backup over about
    a quarter of a megabyte broke Android's 1 MB limit (`TransactionTooLargeException`: the app
    died as the picker opened, leaving an empty file). Not the cache dir: Android clears it when
    storage runs low.
    An app from before it answers UNIMPLEMENTED, and the page says to update the app.
- `src/services/nativeShell.ts` detects the shell (`window.Capacitor`, set by the shell before
  the page runs) and loads `src/services/native/` with a dynamic `import()`, so browsers never
  download it. The decisions are pure and tested in `src/domain/nativeNotifications.ts`.
- Alarms use `AlarmManager.setAlarmClock`: exact, wakes the phone, not held back by Doze,
  and shown as the next alarm on the lock screen. The page plays no alarm sound inside the
  app (the notification rings), unless Android won't show notifications.
- Build in a cloud session: `scripts/cloud-setup.sh` sets it all up.
- Build locally: JDK 21 and the Android SDK (platform 37 and platform-tools; Gradle can fetch it, but the SDK
  repository now names it `android-37.0` and AGP 8.13 asks for `android-37`: copy
  `platforms/android-37.0` to `platforms/android-37` and set `path` and `api-level` to 37 in
  its package.xml), then
  `npx cap sync android && cd android && ./gradlew assembleRelease` (add `-PtcPreview` for TC
  Preview; `:app:testReleaseUnitTest` runs the native unit tests). CI:
  `.github/workflows/android.yml`, with the shared setup in `.github/actions/android-setup`. It
  builds (and publishes TC Preview) only when a push changes what goes into the APK: `android/`,
  `android-offline/`, `capacitor.config.ts`, the version or the Capacitor packages, or the
  workflow itself (`.github/scripts/apk-inputs-changed.mjs`); web-only pushes skip it. Branches
  build through their pull request; pushes to `main` build and release.
- TC Preview (`-PtcPreview`): `applicationIdSuffix ".preview"`, label "TC Preview",
  `BuildConfig.PREVIEW`. `SiteChoice.java` saves the chosen address and starts the bridge with
  the bundled config's `server.url` swapped for it; `SiteAddress.java` (unit tested) accepts
  only the live site and its Netlify deploys (`<name>--timelineclockapp.netlify.app`).
- **Merge order:** the app runs whatever Netlify serves from `main`, so web code the native
  side depends on must be deployed before (or with) the APK that needs it.
