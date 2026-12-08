import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCode2,
  Link2,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import { DEFAULT_APK_URL } from '../utils/constants';

interface ApkSetupModalProps {
  open: boolean;
  onClose: () => void;
}

const APK_URL_STORAGE_KEY = 'jajali_apk_url';

const WORKFLOW_YAML = `name: Build JAJALI Business Android APK

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Set up Java 17
        uses: actions/setup-java@v5
        with:
          distribution: temurin
          java-version: 17

      - name: Configure Android SDK (API 34)
        run: |
          set +o pipefail
          SDK_DIR="\${ANDROID_HOME:-\${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
          echo "ANDROID_HOME=\$SDK_DIR" >> "\$GITHUB_ENV"
          echo "ANDROID_SDK_ROOT=\$SDK_DIR" >> "\$GITHUB_ENV"
          SDKMANAGER="\$(command -v sdkmanager || true)"
          if [ -z "\$SDKMANAGER" ] && [ -x "\$SDK_DIR/cmdline-tools/latest/bin/sdkmanager" ]; then
            SDKMANAGER="\$SDK_DIR/cmdline-tools/latest/bin/sdkmanager"
          fi
          if [ -z "\$SDKMANAGER" ]; then
            SDKMANAGER="\$(find "\$SDK_DIR" -name sdkmanager -type f 2>/dev/null | head -n 1 || true)"
          fi
          if [ -z "\$SDKMANAGER" ]; then
            echo "sdkmanager not found in \$SDK_DIR"
            exit 1
          fi
          yes | "\$SDKMANAGER" --licenses > /dev/null 2>&1 || true
          "\$SDKMANAGER" "platform-tools" "platforms;android-34" "build-tools;34.0.0"

      - name: Setup Gradle cache
        uses: gradle/actions/setup-gradle@v4

      - name: Install dependencies and build web app
        env:
          VITE_APK_URL: https://github.com/\${{ github.repository }}/releases/latest/download/jajali.apk
        run: |
          if [ -f package-lock.json ]; then npm ci; else npm install --legacy-peer-deps; fi
          npm run build

      - name: Add Capacitor Android platform and sync native bridge
        run: |
          npm install --no-save --legacy-peer-deps @capacitor/core@^6.2.0 @capacitor/cli@^6.2.0 @capacitor/android@^6.2.0
          if [ ! -d "android" ]; then npx cap add android; fi
          bash android-native/sync-android.sh
          npx cap sync android

      - name: Build Debug APK with Gradle
        working-directory: android
        run: |
          chmod +x gradlew
          ./gradlew assembleDebug --no-daemon

      - name: Prepare jajali.apk
        run: cp android/app/build/outputs/apk/debug/app-debug.apk jajali.apk

      - name: Upload jajali.apk workflow artifact
        uses: actions/upload-artifact@v4
        with:
          name: jajali-apk
          path: jajali.apk

      - name: Publish GitHub Release with jajali.apk
        env:
          GH_TOKEN: \${{ github.token }}
        run: |
          TAG="apk-v1.0.\${{ github.run_number }}.\${{ github.run_attempt }}"
          gh release create "\$TAG" jajali.apk \\
            --title "JAJALI Business Android APK ($TAG)" \\
            --notes "In-app direct calling, SIM selection, Caller ID overlay, and Spam block APK." \\
            --latest
`;

function loadSavedApkUrl(): string {
  try {
    const saved = localStorage.getItem(APK_URL_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // ignore
  }
  return DEFAULT_APK_URL;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export const ApkSetupModal: React.FC<ApkSetupModalProps> = ({ open, onClose }) => {
  const [apkUrl, setApkUrl] = useState<string>(loadSavedApkUrl);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [apkAvailable, setApkAvailable] = useState<boolean | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [githubRepo, setGithubRepo] = useState('');

  const verifyApkEndpoint = async (urlToCheck: string): Promise<boolean> => {
    const target = urlToCheck.trim();
    if (!target) {
      setApkAvailable(false);
      setStatusMessage('Pehle valid APK URL daalein.');
      return false;
    }

    // External HTTPS .apk / GitHub Release URLs cannot be CORS-fetched by browsers due to 302 redirects
    if (/^https:\/\/.*\.apk(\?.*)?$/i.test(target)) {
      setApkAvailable(true);
      setStatusMessage(
        'GitHub Release / HTTPS APK link connected hai. Download dabane par actual jajali.apk khulega.',
      );
      return true;
    }

    setChecking(true);
    setStatusMessage('');
    try {
      const response = await fetch(target, {
        method: 'GET',
        headers: { Range: 'bytes=0-15' },
      });

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (!response.ok || contentType.includes('text/html')) {
        setApkAvailable(false);
        setStatusMessage(
          'Actual jajali.apk abhi is server par uploaded nahi hai (HTML fallback block kiya gaya). Neeche apna GitHub Repo naam daalkar GitHub Release APK link connect karein.',
        );
        return false;
      }

      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const isZipApk = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
      if (!isZipApk) {
        setApkAvailable(false);
        setStatusMessage(
          'Is URL par valid Android APK binary nahi mili. Kripya sahi jajali.apk link dein.',
        );
        return false;
      }

      setApkAvailable(true);
      setStatusMessage('Actual jajali.apk verified aur download ke liye taiyar hai.');
      return true;
    } catch {
      setApkAvailable(false);
      setStatusMessage(
        'jajali.apk server par nahi mila. GitHub Actions se build karke Release link connect karein.',
      );
      return false;
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (open) {
      void verifyApkEndpoint(apkUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleDownloadApk = async () => {
    const target = apkUrl.trim();
    setDownloading(true);
    try {
      const ok = await verifyApkEndpoint(target);
      if (!ok) return;

      if (target.startsWith('/')) {
        const res = await fetch(target);
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        const blob = await res.blob();
        const headBytes = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
        if (
          !res.ok ||
          contentType.includes('text/html') ||
          headBytes[0] !== 0x50 ||
          headBytes[1] !== 0x4b
        ) {
          setApkAvailable(false);
          setStatusMessage(
            'Server par actual jajali.apk file nahi mili (HTML fallback block kiya gaya).',
          );
          return;
        }
        triggerBlobDownload(blob, 'jajali.apk');
      } else {
        const a = document.createElement('a');
        a.href = target;
        a.download = 'jajali.apk';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } finally {
      setDownloading(false);
    }
  };

  const handleSaveApkUrl = () => {
    const clean = apkUrl.trim() || DEFAULT_APK_URL;
    setApkUrl(clean);
    try {
      localStorage.setItem(APK_URL_STORAGE_KEY, clean);
    } catch {
      // ignore
    }
    void verifyApkEndpoint(clean);
  };

  const handleApplyGithubRepo = () => {
    const cleaned = githubRepo
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');
    if (!cleaned.includes('/')) {
      setStatusMessage('Format: username/repo-name (jaise: jajali/business-app)');
      return;
    }
    const releaseUrl = `https://github.com/${cleaned}/releases/latest/download/jajali.apk`;
    setApkUrl(releaseUrl);
    try {
      localStorage.setItem(APK_URL_STORAGE_KEY, releaseUrl);
    } catch {
      // ignore
    }
    void verifyApkEndpoint(releaseUrl);
  };

  const handleDownloadWorkflow = () => {
    const blob = new Blob([WORKFLOW_YAML], { type: 'text/yaml;charset=utf-8' });
    triggerBlobDownload(blob, 'build-apk.yml');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="apk-modal-title"
    >
      <div className="w-full sm:max-w-2xl bg-white dark:bg-[#171E1B] border border-[#E2E7E4] dark:border-[#26302B] rounded-t-3xl sm:rounded-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#0B7A4B]/10 dark:bg-[#2FB375]/15 flex items-center justify-center text-[#0B7A4B] dark:text-[#2FB375]">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="apk-modal-title"
                className="text-lg font-bold text-[#141A17] dark:text-[#ECF1EE]"
              >
                JAJALI Business Android APK
              </h2>
              <p className="text-xs text-[#5C6B63] dark:text-[#96A59D]">
                In-App Direct Calling + SIM Selection + Caller ID Popup
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#5C6B63] hover:bg-[#F0F3F1] dark:hover:bg-[#222B27] cursor-pointer"
            aria-label="Band karein"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {statusMessage && (
          <div
            className={`p-3.5 rounded-xl border text-xs leading-relaxed flex items-start gap-2.5 ${
              apkAvailable
                ? 'bg-[#16A34A]/10 border-[#16A34A]/30 text-[#15803D] dark:text-[#4ADE80]'
                : 'bg-[#D97706]/10 border-[#D97706]/30 text-[#92400E] dark:text-[#FCD34D]'
            }`}
          >
            {apkAvailable ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{statusMessage}</span>
          </div>
        )}

        <div className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] space-y-3">
          <div className="font-semibold text-sm text-[#141A17] dark:text-[#ECF1EE] flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#0B7A4B] dark:text-[#2FB375]" />
            <span>Actual jajali.apk Link Connect Karein</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={apkUrl}
              onChange={(e) => setApkUrl(e.target.value)}
              placeholder="/jajali.apk ya https://github.com/user/repo/releases/latest/download/jajali.apk"
              className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-white dark:bg-[#171E1B] border border-[#DCE2DE] dark:border-[#2A352F] text-xs font-mono"
            />
            <button
              type="button"
              onClick={handleSaveApkUrl}
              disabled={checking}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-[#DCE2DE] dark:border-[#2A352F] bg-white dark:bg-[#171E1B] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {checking ? 'Checking...' : 'Verify Link'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center pt-1">
            <input
              type="text"
              value={githubRepo}
              onChange={(e) => setGithubRepo(e.target.value)}
              placeholder="GitHub Repo (jaise: username/jajali-business)"
              className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#171E1B] border border-[#DCE2DE] dark:border-[#2A352F] text-xs"
            />
            <button
              type="button"
              onClick={handleApplyGithubRepo}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#0B7A4B]/10 dark:bg-[#2FB375]/15 text-[#0B7A4B] dark:text-[#2FB375] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>GitHub Release Link Connect Karein</span>
            </button>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#F6F8F7] dark:bg-[#0F1412] border border-[#DCE2DE] dark:border-[#2A352F] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-sm text-[#141A17] dark:text-[#ECF1EE] flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0B7A4B] dark:text-[#2FB375]" />
              <span>Mobile se GitHub Actions APK Build Setup</span>
            </div>
            <button
              type="button"
              onClick={handleDownloadWorkflow}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#DCE2DE] dark:border-[#2A352F] bg-white dark:bg-[#171E1B] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Download build-apk.yml</span>
            </button>
          </div>

          <ol className="space-y-1.5 text-xs text-[#35403A] dark:text-[#C4D0C9] list-decimal list-inside leading-relaxed">
            <li>
              AI Studio se project ZIP download karein (ya GitHub par push karein).
            </li>
            <li>
              Mobile Chrome mein <strong>github.com</strong> par nayi repository banayein aur files upload/push karein (ensure karein <code className="font-mono">.github/workflows/build-apk.yml</code> aur <code className="font-mono">android-native/*</code> upload hon).
            </li>
            <li>
              Repository ke <strong>Actions</strong> tab mein <strong>Build JAJALI Business Android APK</strong> run hoga aur 3–4 minute mein <strong>Releases</strong> section mein <code className="font-mono">jajali.apk</code> publish kar dega.
            </li>
            <li>
              Upar apna <code className="font-mono">username/repo</code> daalkar <strong>GitHub Release Link Connect Karein</strong> dabayein.
            </li>
          </ol>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleDownloadApk}
            disabled={downloading || checking || apkAvailable === false}
            className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#0B7A4B] hover:bg-[#09663E] dark:bg-[#2FB375] dark:text-[#08150E] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4" />
            <span>
              {downloading
                ? 'Downloading jajali.apk...'
                : apkAvailable
                ? 'Download jajali.apk'
                : 'jajali.apk abhi available nahi hai'}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-5 py-2.5 rounded-xl border border-[#DCE2DE] dark:border-[#2A352F] text-sm font-medium cursor-pointer"
          >
            Band karein
          </button>
        </div>
      </div>
    </div>
  );
};
