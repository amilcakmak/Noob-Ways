#!/usr/bin/env bash
set -euo pipefail

# Generates a persistent Android release signing keystore LOCALLY on your computer.
# Never commit the generated .jks file or paste passwords into a public repository.

OUT_FILE="${1:-noobsways-release.jks}"
ALIAS="${2:-noobsways}"

if [ -f "$OUT_FILE" ]; then
  echo "Refusing to overwrite existing keystore: $OUT_FILE" >&2
  exit 1
fi

echo "=== Noobs-Ways Android Release Keystore Generator ==="
echo "Output file : $OUT_FILE"
echo "Key alias   : $ALIAS"
echo ""
read -rsp "Enter keystore password (min 6 chars): " STORE_PASS
echo ""
read -rsp "Confirm keystore password: " STORE_PASS_CONFIRM
echo ""
if [ "$STORE_PASS" != "$STORE_PASS_CONFIRM" ]; then
  echo "Passwords do not match." >&2
  exit 1
fi
if [ "${#STORE_PASS}" -lt 6 ]; then
  echo "Password must be at least 6 characters." >&2
  exit 1
fi

read -rsp "Enter key password (press Enter to reuse keystore password): " KEY_PASS
echo ""
if [ -z "$KEY_PASS" ]; then
  KEY_PASS="$STORE_PASS"
fi

keytool -genkeypair -v \
  -keystore "$OUT_FILE" \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -alias "$ALIAS" \
  -storepass "$STORE_PASS" \
  -keypass "$KEY_PASS" \
  -dname "CN=Noobs-Ways, OU=Mobile, O=Noobs-Ways, C=TR"

echo ""
echo "=== Keystore created successfully! ==="
echo "Back up $OUT_FILE and both passwords safely (you need the exact same key for all future APK updates)."
echo ""
echo "=== Certificate Fingerprints (for Firebase / Google Sign-In) ==="
keytool -list -v -keystore "$OUT_FILE" -alias "$ALIAS" -storepass "$STORE_PASS" | grep -E "SHA1:|SHA256:" || true
echo ""
echo "=== Next step: Add these 4 GitHub Secrets ==="
echo "Go to GitHub -> Settings -> Secrets and variables -> Actions:"
echo "  1. ANDROID_KEYSTORE_BASE64    -> output of: base64 -w 0 \"$OUT_FILE\"   (macOS: base64 -i \"$OUT_FILE\" | tr -d '\\n')"
echo "  2. ANDROID_KEYSTORE_PASSWORD  -> your keystore password"
echo "  3. ANDROID_KEY_ALIAS          -> $ALIAS"
echo "  4. ANDROID_KEY_PASSWORD       -> your key password"
