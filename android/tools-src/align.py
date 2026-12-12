# Căn lề 4 byte cho các mục lưu không nén trong APK (giống zipalign)
import sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
zi = zipfile.ZipFile(src)
with zipfile.ZipFile(dst, 'w') as zo:
    for info in zi.infolist():
        data = zi.read(info.filename)
        ni = zipfile.ZipInfo(info.filename, date_time=info.date_time)
        ni.compress_type = info.compress_type
        ni.external_attr = info.external_attr
        ni.extra = b''
        if info.compress_type == zipfile.ZIP_STORED:
            off = zo.fp.tell() + 30 + len(info.filename.encode('utf-8'))
            pad = (-off) % 4
            ni.extra = b'\x00' * pad
        zo.writestr(ni, data)
