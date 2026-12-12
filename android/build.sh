#!/bin/bash
# Đóng gói APK Xoay rubik cùng Ếch cốm (không cần Android Studio).
# Cần: JDK 17+, Python 3, zip, và các công cụ trong thư mục TOOLS (xem README).
# Biến: VC (versionCode), VN (versionName), TOOLS, KEYSTORE (.p12), KEYPASS_FILE, KEYALIAS
set -e
A=$(cd "$(dirname "$0")" && pwd); W=$A/../web/www; O=$A/out
T=${TOOLS:-$A/../tools}
VC=${VC:-1}; VN=${VN:-1.0.0}
KEYSTORE=${KEYSTORE:?Đặt KEYSTORE=đường dẫn file .p12}; KEYPASS_FILE=${KEYPASS_FILE:?Đặt KEYPASS_FILE=file chứa mật khẩu}; KEYALIAS=${KEYALIAS:-echxoaykhoi}
rm -rf $O; mkdir -p $O/classes $O/assets
cp -r $W $O/assets/www
$T/prebuilt/linux/aapt2 compile --dir $A/res -o $O/res.zip
$T/prebuilt/linux/aapt2 link -I $T/prebuilt/android-framework.jar --manifest $A/AndroidManifest.xml -A $O/assets $O/res.zip \
  --min-sdk-version 24 --target-sdk-version 33 --version-code $VC --version-name $VN --java $O/gen -o $O/base.apk
javac --release 8 -cp $T/android-all-13-robolectric-9030017.jar -nowarn -Xlint:-options -d $O/classes $(find $A/src $O/gen -name '*.java')
java -cp $T/dalvik-dx-16.0.1.jar com.android.dx.command.Main --dex --min-sdk-version=24 --output=$O/classes.dex $O/classes
cp $O/base.apk $O/unsigned.apk
(cd $O && zip -q -0 unsigned.apk classes.dex)
python3 -I $A/tools-src/align.py $O/unsigned.apk $O/aligned.apk
javac -cp $T/apksig-2.3.0.jar -d $O/tools $A/tools-src/Sign.java $A/tools-src/Verify.java
java --add-exports java.base/sun.security.x509=ALL-UNNAMED --add-exports java.base/sun.security.pkcs=ALL-UNNAMED --add-exports java.base/sun.security.util=ALL-UNNAMED -cp $T/apksig-2.3.0.jar:$O/tools Sign $O/aligned.apk $O/app.apk $KEYSTORE $KEYPASS_FILE $KEYALIAS
java -cp $T/apksig-2.3.0.jar:$O/tools Verify $O/app.apk
