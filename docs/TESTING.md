# Kiểm thử Góc Đẹp AI 1.3

Kết quả ngày 19/12/2026. Mô hình MediaPipe chạy thật đã được kiểm tra với các khung video canvas có ảnh người và vật thể. Camera/zoom phần cứng và Gemini được giả lập; **chưa thử Android vật lý, zoom phần cứng thật hoặc Gemini bằng API key thật**.

## Kết quả đã xác thực

| Phạm vi                      | Kết quả                              | Cách kiểm tra                                          |
| ---------------------------- | ------------------------------------ | ------------------------------------------------------ |
| TypeScript, production build | Đạt                                  | `npm run check`                                        |
| Unit và API integration      | 47 test đạt, 6 file                  | Vitest; provider Gemini giả lập                        |
| Luồng trình duyệt            | 21 nhóm đạt                          | Playwright; camera, detector và Gemini mock            |
| Nhận hình tại máy thật       | 12 nhóm đạt                          | MediaPipe/WASM thật; các ảnh được đưa vào video canvas |
| Thư viện production          | 0 lỗ hổng được npm báo               | `npm audit --omit=dev --audit-level=high`              |
| GitHub Actions               | Workflow tự kiểm tra mỗi commit main | `.github/workflows/ci.yml`, Node.js 22                 |

Môi trường cục bộ dùng Node.js 24 và Chromium 158.0.8127.0. Xem [browser-report.json](browser-report.json) và [vision-report.json](vision-report.json). Đây là một lượt kiểm tra trong môi trường mô phỏng, không thay thế việc thử camera trên điện thoại thật.

## Giao diện, chọn chủ thể và Gemini

- Camera mở ngay, phủ khung ở 320×740, 360×800, 390×844, 412×915, 844×390 và 1440×1000; nút chụp nằm trong màn hình, không tràn ngang/dọc, không cần chọn Người/Vật.
- Chạm đồ vật khi có người trong ảnh; nhận nhóm, chọn cá nhân và cả nhóm; kéo khoanh vùng chưa xác định.
- Giữ 12 mẫu bố cục thủ công, ẩn dấu mục tiêu tự động khi đã giữ một mẫu khác.
- Zoom gọi `applyConstraints`, đọc lại settings; thử track không hỗ trợ zoom và lỗi áp dụng. Camera được mô phỏng thay đổi pixel sau zoom, không chỉ kiểm tra giá trị thanh trượt.
- Ảnh chọn từ máy không tự gửi Gemini. Camera phân tích thủ công hiển thị đúng phản hồi; context chứa loại/vùng chủ thể đã chọn và zoom. Thử áp dụng mức zoom từ phản hồi mock; đổi chủ thể trong khi yêu cầu đang chờ thì hủy/bỏ kết quả cũ.
- Tải JPEG khớp năm tỷ lệ, gồm toàn màn hình; ảnh không có chữ/lưới hướng dẫn.
- 15 nguyên tắc có liên kết nguồn; từ chối quyền camera có lối chọn ảnh; rời trang dừng camera; không có lỗi JavaScript.

## Mô hình nhận hình thật

`browser-vision-check.py` không giả lập kết quả detector. BlazeFace và EfficientDet-Lite0 của build chạy trong Web Worker, Chromium WebGL 2/SwiftShader. Ảnh chân dung là tài nguyên có ghi nhận trong repository. Ảnh mèo/chó thử nghiệm lấy từ [mẫu chính thức MediaPipe](https://storage.googleapis.com/mediapipe-tasks/object_detector/cat_and_dog.jpg), kiểm tra SHA-256 trước khi dùng; chỉ sao chép tạm vào build kiểm thử và xóa sau đó, không đóng gói vào ứng dụng.

- Tự nhận người; lia qua trái/phải; nhận hai người và nhóm không đếm trùng mặt/cơ thể; chạm chọn từng người/cả nhóm; mất nhóm thì báo mất dấu.
- Nhận và chạm khóa vật/động vật qua EfficientDet-Lite0 thật.
- Chụp sau zoom mô phỏng, tải ảnh và so pixel với video: sai khác RGB trung bình **0.0** trong fixture này. Phép thử dùng đường chụp video fallback, không xác nhận đường ImageCapture/các ống kính của điện thoại thật.
- Chụp tiếp tái dùng worker, rời trang dừng camera, mở lại offline nhận hình bằng model cache; không có ảnh riêng/API trong cache và không gửi ảnh lên server.
- Các lượt đổi vị trí trong lần chạy này phản hồi sau **425, 347, 258, 511 ms** (trung vị 386 ms).

Thời gian trên không phải benchmark Android hay cam kết độ trễ/FPS. Tải lần đầu, làm nóng model, điện thoại yếu, thiếu sáng, mặt nhỏ, che khuất và chuyển động nhanh có thể làm kết quả chậm/sai. Nhận đồ vật chỉ hỗ trợ các nhãn model; nhóm chỉ gồm những người đang nhận được. Ghép chủ thể là hình học tạm thời, không nhận danh tính. Vùng khoanh tay không tự biến thành bộ theo dõi vật thể.

Phần phong cảnh tức thời dựa trên độ sáng/cạnh tương phản khi không có vật thể. Gemini tham khảo 15 nguyên tắc trong prompt; không được huấn luyện lại trên tác phẩm nhiếp ảnh gia. Không hứa nhận thẩm mỹ mọi cảnh hay tự tạo ảnh độc đáo.

## Chạy lại

```bash
npm ci
npm run check
npm audit --omit=dev --audit-level=high
python -m pip install playwright pillow
python -m playwright install chromium
python scripts/browser-check.py
python scripts/browser-vision-check.py
```

Script tự mở server production ở cổng 3012, cần chạy lần lượt. Ảnh/báo cáo kiểm thử ghi trong `artifacts/` được Git bỏ qua. Có thể đặt `CHROMIUM_EXECUTABLE` nếu Chromium ở đường dẫn riêng. Không cần Gemini key. Trình duyệt kiểm tra model thật cần WebGL 2; headless có thể dùng SwiftShader.

## Cần thử trên Android sau deploy HTTPS

1. Trong Render, giữ `GEMINI_API_KEY`/`GEMINI_MODEL` trong biến môi trường; deploy commit mới rồi tải lại website. Không commit hoặc gửi key vào chat.
2. Cho phép camera trong Chrome, thử trước/sau, dọc/ngang, rời ứng dụng rồi mở lại. Camera chính phải phủ màn hình và tự nhận cảnh.
3. Chạm một người, một vật và chọn cả nhóm; lia máy, che chủ thể và kiểm tra mất dấu. Khoanh vùng vật chưa nhận được, chọn lại sau khi lia/zoom.
4. Nếu camera có cung cấp zoom: thử nút, thanh trượt, hai ngón, ảnh xuất và giới hạn min/max. Nếu không có: kiểm tra hướng dẫn tiến/lùi. So khung ảnh thực tế khi camera dùng ImageCapture; không suy ra chất lượng HDR/ống kính từ mô phỏng.
5. Bật Gemini, đồng ý gửi khung, kiểm tra nhận xét/zoom đúng chủ thể. Thử lỗi quota/mạng/key và việc tắt tính năng; phần nhận hình tại máy vẫn hoạt động.
6. Thử năm tỷ lệ, ảnh tải về/thư viện/chia sẻ, cài PWA, mở lại offline và thông báo cập nhật.

Docker, Render triển khai bản mới và phần cứng điện thoại chưa được xác thực trong lượt cục bộ này. Mã nguồn đã sẵn cấu hình triển khai; code trên GitHub không đồng nghĩa hosting đã chạy bản mới.
