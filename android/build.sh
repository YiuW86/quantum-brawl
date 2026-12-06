#!/bin/bash
# Builds the Quantum Brawl APK without Gradle: aapt -> javac -> dx -> zipalign -> apksigner
set -e
cd "$(dirname "$0")"
SDK=/usr/lib/android-sdk/platforms/android-23/android.jar
OUT=build
rm -rf $OUT && mkdir -p $OUT/gen $OUT/classes $OUT/assets
cp -r ../game/dist $OUT/assets/www
aapt package -f -m -J $OUT/gen -M AndroidManifest.xml -S res -I $SDK
javac -nowarn --release 8 -classpath $SDK -d $OUT/classes $(find src $OUT/gen -name '*.java') 2>&1 | grep -v "warning" || true
dalvik-exchange --dex --output=$OUT/classes.dex $OUT/classes
aapt package -f -M AndroidManifest.xml -S res -A $OUT/assets -I $SDK -0 arsc -F $OUT/unsigned.apk
(cd $OUT && aapt add -f unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 $OUT/unsigned.apk $OUT/aligned.apk
[ -f debug.keystore ] || keytool -genkeypair -keystore debug.keystore -storepass android -keypass android -alias qb -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Quantum Brawl" >/dev/null 2>&1
apksigner sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android --ks-key-alias qb --out ../QuantumBrawl.apk $OUT/aligned.apk
apksigner verify ../QuantumBrawl.apk && echo "APK OK: $(du -h ../QuantumBrawl.apk | cut -f1)"
