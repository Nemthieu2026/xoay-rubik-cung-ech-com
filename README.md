# Xoay rubik cùng Ếch cốm

App Android hướng dẫn các bạn 10–15 tuổi xếp khối Rubik, có chú ếch Cốm đi cùng.

![Logo](docs/logo.png)

## Tính năng
- **Chơi khối 3D ảo:** 2×2, 3×3, 4×4, 5×5; ba mức Dễ, Vừa, Khó. Vuốt trên khối để xoay một lớp, vuốt ra ngoài để đổi góc nhìn.
- **Gợi ý:** bấm 💡 hoặc đứng yên 5 giây, ếch chỉ lượt tiếp theo bằng mũi tên và lời giải thích.
- **Chụp khối thật (3×3):** chụp 6 mặt, sửa ô nhận sai màu, app chỉ từng bước đến khi xếp xong (bộ giải hai pha Kociemba).
- **Bảng điểm:** lưu điểm theo tên và loại khối, có sao và kỷ lục.
- **Màn chúc mừng:** pháo giấy, ếch nhảy, nhạc vui.
- **Học cách xếp:** ký hiệu xoay và 7 bước cơ bản cho khối 3×3, có hoạt hình minh hoạ.

| Trang chủ | Gợi ý | Chúc mừng | Khối thật |
|---|---|---|---|
| ![](docs/1-trang-chu.png) | ![](docs/2-goi-y.png) | ![](docs/3-chuc-mung.png) | ![](docs/4-huong-dan-khoi-that.png) |

## Dùng trên iPhone
Mở trang https://nemthieu2026.github.io/xoay-rubik-cung-ech-com/ bằng Safari, bấm nút Chia sẻ rồi chọn **Thêm vào Màn hình chính**. App mở toàn màn hình như app thật, chạy được cả khi không có mạng sau lần mở đầu. Trang web lấy từ nhánh `gh-pages` (bản sao của `web/www`).

## Cấu trúc
- `web/src/` – mã nguồn JavaScript (khối 3D, bộ giải, camera, âm thanh, giao diện).
- `web/www/` – bản web đã đóng gói (mở `index.html` qua máy chủ https hoặc localhost để chạy thử).
- `android/` – vỏ Android WebView (package `vn.echxoaykhoi.app`) và script đóng gói APK.

## Đóng gói lại
```bash
cd web && npm install
npx esbuild src/main.js --bundle --format=iife --minify --target=chrome90,safari15 --outfile=www/js/app.js
npx esbuild src/solver-worker.js --bundle --format=iife --minify --target=chrome90,safari15 --outfile=www/js/solver-worker.js
```
Công cụ Android (tải từ Maven Central vào thư mục `tools/`): `org.apktool:apktool-lib:3.0.3` (giải nén `prebuilt/linux/aapt2` và `prebuilt/android-framework.jar`), `com.jakewharton.android.repackaged:dalvik-dx:16.0.1`, `com.android.tools.build:apksig:2.3.0`, `org.robolectric:android-all:13-robolectric-9030017`. Sau đó:
```bash
KEYSTORE=khoa.p12 KEYPASS_FILE=matkhau.txt VC=2 VN=1.0.1 android/build.sh
```
Khoá ký không nằm trong kho này. Muốn cài đè lên bản đã cài thì phải ký bằng đúng khoá cũ.

## Thư viện và giấy phép
- [three.js](https://threejs.org) – MIT
- [cubejs](https://github.com/ldez/cubejs) – bộ giải Kociemba, MIT
- Nhạc và âm thanh được tạo trực tiếp bằng Web Audio trong app, không dùng file nhạc ngoài.
