# Kiểm thử Góc Đẹp AI

Kết quả ngày 18/12/2026 cho mã nguồn trong repository. Kiểm thử trình duyệt dùng Chromium 158 và kích thước màn hình điện thoại; **chưa kiểm thử Android vật lý hoặc Gemini bằng API key thật**.

## Kết quả đã xác thực

| Phạm vi | Kết quả | Cách kiểm tra |
| --- | --- | --- |
| TypeScript, production build | Đạt | `npm run check` |
| Unit và API integration | 23 test đạt | Vitest; provider Gemini được giả lập |
| Luồng trình duyệt | 23 nhóm đạt | Playwright; camera giả lập và phản hồi AI mock |
| GitHub Actions | Đạt trên Node.js 22 | Workflow `.github/workflows/ci.yml` |
| Thư viện production | 0 lỗ hổng được npm báo tại thời điểm kiểm tra | `npm audit --omit=dev --audit-level=high` |

Môi trường kiểm tra cục bộ dùng Node.js 24. Báo cáo từng nhóm trình duyệt nằm trong [browser-report.json](browser-report.json). Đây là kết quả một lượt kiểm tra, không thay thế việc thử trên điện thoại thật sau khi triển khai.

Lượt nâng cấp bố cục trực tiếp bổ sung kiểm tra 12 mẫu SVG và lật hướng; mặc định tự nhận cảnh; quyền gửi tự động riêng với quyền cũ; tự gọi Gemini mock khi camera ổn định; giới hạn ≥12 giây; nghỉ khi 429; bỏ gợi ý cũ khi lia máy và khi phản hồi trễ; nhớ tạm dừng AI sau Chụp tiếp. Không gọi Gemini thật trong kiểm thử.

Các luồng đã thử gồm bố cục 320–1440 px và xoay ngang; mở/đổi/dừng camera; từ chối quyền camera; chọn ảnh; nén khung hình gửi AI; tải JPEG đúng tỷ lệ; xử lý thiếu key; hiển thị gợi ý và tọa độ trên ảnh đã phân tích; bỏ phản hồi cũ khi đổi chế độ; tải lại giao diện khi ngoại tuyến; kiểm tra cache không chứa API hoặc ảnh người dùng.

## Chạy lại

```bash
npm ci
npm run check
npm audit --omit=dev --audit-level=high
```

Kiểm tra trình duyệt cần Python 3, Playwright và Pillow. Script tự mở server production ở cổng 3012, ghi ảnh chụp và báo cáo vào thư mục `artifacts/` đã được Git bỏ qua.

```bash
python -m pip install playwright pillow
python -m playwright install chromium
python scripts/browser-check.py
```

Nếu Chromium được cài ở đường dẫn khác, đặt biến môi trường `CHROMIUM_EXECUTABLE`. Không cần API key; phản hồi thành công của AI được mock có chủ đích và trường hợp thiếu key được kiểm tra qua backend thật.

## Cần thử sau khi triển khai HTTPS

1. Nhập `GEMINI_API_KEY` trong dashboard hosting và kiểm tra model tài khoản được phép truy cập; không commit key lên Git.
2. Mở link HTTPS bằng Chrome trên Android, cho phép camera; thử camera trước/sau, chuyển ứng dụng rồi quay lại và xoay ngang/dọc.
3. Mở camera ở **Tự động**, đồng ý **Bật AI trực tiếp**; giữ máy một nhịp, xác nhận mẫu bố cục và hướng dẫn tương ứng với cảnh thật mà không bấm phân tích. Lia sang cảnh khác, thử giữ mẫu thủ công/lật hướng rồi về Tự gợi ý. Với ảnh chọn từ máy, vẫn bấm **AI gợi ý**. Kiểm tra lỗi mạng, hết quota, tạm dừng và key không hợp lệ.
4. Thử cả bốn tỷ lệ, tải ảnh, kiểm tra ảnh trong thư viện điện thoại và chức năng chia sẻ nếu trình duyệt hỗ trợ.
5. Thêm ứng dụng vào màn hình chính, mở lại khi mất mạng và kiểm tra luồng cập nhật PWA sau lần deploy tiếp theo.

Docker, triển khai trên hosting và các giới hạn phần cứng như độ phân giải camera/chia sẻ file chưa được xác thực trong lượt kiểm tra này. Giao diện và backend đã sẵn cấu hình để triển khai; repository chưa đồng nghĩa với một website công khai đang chạy.
