# GitHub and Android build notes

This file records the fixes made after the failed **Build Android APK** workflow
and should be kept when synchronizing files from AI Studio. Preserve these changes
when importing newer generated files.

## GitHub Actions failure

- Failed job: **Build Android APK** (`build-apk`) in run
  `53019532914`, job `164169009150`, on `main`.
- The **Setup Node.js 22** step failed before Java setup, dependency installation,
  tests, or APK build.
- Root cause from the log:
  `Dependencies lock file is not found ... Supported file patterns: package-lock.json,npm-shrinkwrap.json,yarn.lock`
- The workflow uses `actions/setup-node@v4` with `cache: npm` and later runs
  `npm ci --legacy-peer-deps`. Both expect a committed npm lockfile.
- Fix: `package-lock.json` was generated from the existing `package.json` using
  `npm install --package-lock-only --legacy-peer-deps` and committed. Do not remove
  npm caching or replace `npm ci` to work around a missing lockfile.
- Local verification succeeded with `npm ci --legacy-peer-deps`, `npm run lint`,
  `npm test` (83 tests passed), and `npm run build`.

## Android fullscreen behavior

- The app previously inherited the Android system status and navigation bars.
- `android/app/src/main/java/com/noobsways/game/MainActivity.java` now hides system
  bars on activity creation and whenever the activity regains window focus, using
  `WindowInsetsControllerCompat` with transient system bars shown by swipe.
- Preserve this `MainActivity` behavior when syncing Android files from AI Studio.

## APK build attempt

- The local `./gradlew assembleDebug` attempt did not produce an APK.
- The environment selected Java 27; Gradle failed with
  `Unsupported class file major version 71`.
- Java 21 is the appropriate runtime for this project build, but installing it in
  that environment was denied. No `android/app/build/outputs/apk/debug/app-debug.apk`
  was generated.
- This local Gradle/JDK issue is separate from the original GitHub Actions failure,
  which was the missing npm lockfile.
