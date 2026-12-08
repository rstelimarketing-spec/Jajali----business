# JAJALI Business Android APK Build Guide (Mobile + GitHub Actions)

Is project mein Capacitor Android native calling (`TelecomManager.placeCall`), SIM selection, Caller ID overlay aur Spam blocking ka poora setup pehle se ready hai:

- `.github/workflows/build-apk.yml` — Automatic Android SDK 34 + Java 17 + Gradle APK build aur GitHub Release publisher
- `capacitor.config.json` — Capacitor config (`com.jajali.business`, `webDir: dist`)
- `android-native/AndroidManifest.xml` — Calling, Call Screening aur Overlay permissions
- `android-native/MainActivity.java` — Native bridge loader
- `android-native/NativeBridge.java` — Direct in-app calling (`Native.dial`) aur `onCallEnd`
- `android-native/CallerIdService.java` & `CallerOverlay.java` — Incoming Caller ID & Spam blocker
- `android-native/sync-android.sh` — Native files ko `android/` mein sync karne ki script

## Mobile se APK banane ke steps

1. **Project Download karein**: AI Studio mein upar Export/Download se project ZIP phone mein save karein aur extract karein.
2. **GitHub Repository banayein**: Mobile browser mein `github.com` kholen, login karein, aur **New repository** banayein (for example `jajali-business`).
3. **Files GitHub par dalein**:
   - Repository mein **uploading an existing file** ya Git client (jaise Termux / Spck Editor) se saari project files upload karein.
   - Dhyan rakhein ki `.github/workflows/build-apk.yml` folder aur `android-native/` folder sahi jagah par upload hon (browser upload mein hidden `.github` folder miss ho to GitHub par **Add file > Create new file** mein `.github/workflows/build-apk.yml` type karke paste kar dein).
4. **Automatic APK Build**:
   - Push/commit hote hi GitHub ke **Actions** tab mein `Build JAJALI Business Android APK` workflow apne aap start ho jayega.
   - 3–4 minute mein build complete hone par `jajali.apk` **Releases** section mein publish ho jayega.
5. **Website Button ko APK se Connect karein**:
   - Aapke APK ka permanent direct URL hoga:
     `https://github.com/<APKA_USERNAME>/<REPO_NAME>/releases/latest/download/jajali.apk`
   - Website par **Android APK** button kholkar apna `username/repo` daalein ya `.env` mein `VITE_APK_URL` set karke deploy karein.
