# Tung_LandTech

Ứng dụng xem, tra cứu và biên tập bản đồ địa chính (`SHP`, `GeoJSON`, `GDB`, `KML/KMZ`, `DGN V7/V8`, `DWG`, `DXF`) kết hợp tra cứu **Hỏi đáp & Văn bản Pháp luật Đất đai** (Trung ương và 34 tỉnh/TP), chạy trực tiếp trên trình duyệt, iPhone/iPad (PWA offline) và Android (APK).

**Phiên bản hiện tại:** `2027.01.03`

## Dùng ngay trên trình duyệt (GitHub Pages)

👉 **Mở ứng dụng:** [https://thanhtungces.github.io/Landtech/](https://thanhtungces.github.io/Landtech/)

Không cần cài đặt hay đăng nhập. Dữ liệu bản vẽ CAD/SHP được đọc và xử lý hoàn toàn trên thiết bị của bạn, không tải lên máy chủ.

## Cài đặt trên iPhone / iPad (PWA – chạy offline)

1. Mở [https://thanhtungces.github.io/Landtech/](https://thanhtungces.github.io/Landtech/) bằng **Safari**.
2. Nhấn nút **Chia sẻ** (biểu tượng mũi tên hướng lên).
3. Chọn **Thêm vào Màn hình chính** → **Thêm**.

Ứng dụng tự động lưu sẵn mã nguồn và dữ liệu pháp luật để hoạt động offline (ảnh nền vệ tinh vẫn cần Internet).

## Cài đặt trên Android (APK)

- **Trang phát hành mới nhất (khuyến nghị):** [GitHub Releases – Latest](https://github.com/thanhtungces/Landtech/releases/latest)
- **Tải trực tiếp file APK:** [Tung_LandTech-2027.01.03.apk](https://github.com/thanhtungces/Landtech/raw/main/apk/Tung_LandTech-2027.01.03.apk)

Sau khi tải về, mở file `.apk` và cho phép cài đặt ứng dụng từ nguồn không xác định (nếu máy hỏi) để cài đặt.

## Tính năng chính

- **Định dạng hỗ trợ:** Shapefile (`.shp`/`.zip`), GeoJSON, File Geodatabase (`.gdb` nén `.zip`), KML/KMZ, MicroStation DGN (V7 & V8), AutoCAD DWG và DXF.
- **Hệ tọa độ VN-2000:** Tự động nhận diện / tùy chỉnh kinh tuyến trục và chuyển đổi sang WGS-84.
- **Ảnh nền vệ tinh đa nguồn & Wayback:** Google Satellite/Hybrid/Terrain/Road, Bing, Esri Clarity, Esri World Imagery, Sentinel-2, OSM; xem lùi lịch sử ảnh vệ tinh (Wayback).
- **GPS & Thực địa:** Định vị GPS kèm độ chính xác, xoay bản đồ theo hướng la bàn, bắt điểm đỉnh & dẫn đường tìm mốc, đo khoảng cách / diện tích.
- **Biên tập & Xuất file:** Tắt/bật Layer–Level, tra cứu tờ/thửa/chủ, chỉnh sửa bảng thuộc tính, bảng tọa độ VN-2000 và xuất CAD (`.dxf`) để cắm mốc.
- **Hỏi đáp & Pháp luật Đất đai (tự động cập nhật hằng ngày):**
  - **94** câu hỏi đáp đất đai từ Cổng TTĐT Chính phủ (`chinhsachonline.chinhphu.vn`).
  - **1.232** văn bản pháp luật đất đai Trung ương (Luật, Nghị quyết, Nghị định, Thông tư, Văn bản hợp nhất, Quyết định) từ Cục Quản lý đất đai (`qldd.mae.gov.vn`) & Cổng TTĐT Chính phủ.
  - **1.487** văn bản đất đai của **34 tỉnh/thành phố** (mặc định: Thành phố Đồng Nai).

## Tác giả & Liên hệ

- **Tác giả:** Nguyễn Thanh Tùng
- **Đơn vị:** Đội đo đạc – Văn phòng đăng ký đất đai thành phố Đồng Nai
- **Điện thoại:** [0356198189](tel:0356198189)

© Nguyễn Thanh Tùng. Bảo lưu mọi quyền.