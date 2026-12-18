# Góc Đẹp AI

**Mỗi khoảnh khắc, một góc đẹp.** Web app tiếng Việt hướng dẫn chụp người, phong cảnh và người trong cảnh, với các đường bố cục trực tiếp trên camera. Chạy bằng Chrome Android, có thể thêm vào màn hình chính.

## Triển khai HTTPS để mở trên điện thoại

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/HungNguyen3205/Camera_Ai_Spchup)

1. Mở nút Deploy, kết nối GitHub và chọn repository này. Blueprint `render.yaml` phục vụ cả giao diện và API.
2. Nhập **GEMINI_API_KEY trong dashboard hosting**, không gửi vào chat hay commit lên Git.
3. Kiểm tra **GEMINI_MODEL** theo quyền truy cập của tài khoản, mặc định `gemini-3.1-flash-lite` (đối chiếu tài liệu ngày 18/12/2026).
4. Sau khi deploy, mở URL **HTTPS** được hosting cung cấp trên Android; cho phép camera và thử Người/Phong cảnh.
5. Trong menu Chrome, chọn Thêm vào màn hình chính/Cài đặt ứng dụng nếu có.

Blueprint chọn Render Free nếu tài khoản còn đủ điều kiện; kiểm tra chính sách gói trước khi xác nhận. Hosting và quota Gemini có thể phát sinh phí khi vượt hạn mức; không bảo đảm miễn phí vô hạn. **GitHub Pages không chạy được backend bảo vệ API key của dự án này.**

## Gợi ý bố cục trực tiếp

1. Mở camera trong chế độ **Tự động** mặc định; không cần chọn đúng Người/Phong cảnh hay kiểu ảnh.
2. Đường căn bố cục hiện ngay trên khung ngắm. Ứng dụng dùng phép phân tích độ sáng/cạnh tương phản nhỏ ngay trên thiết bị, khoảng 4 lần/giây, để gợi ý nhanh. Phần này không nhận dạng danh tính, đồ vật hay theo dõi người.
3. Đồng ý **Bật AI trực tiếp** một lần để Gemini tự nhận cảnh và chọn bố cục khi máy đủ ổn định. Quyền gửi ảnh từng lần ở phiên bản cũ không được dùng thay cho quyền gửi tự động mới.
4. Chạm một bố cục để giữ mẫu, **12 bố cục** để mở bộ mẫu, hoặc **Tự gợi ý** để ứng dụng tự chọn lại. Có thể lật hướng và ẩn/hiện đường căn.
5. Bấm chụp, tải JPEG hoặc chia sẻ. Ảnh xuất giữ crop và lật gương như preview, không có đường/chữ hướng dẫn.

Bộ mẫu: 1/3, xoắn ốc vàng, đường chéo, kim tự tháp, chữ S, chữ L, đường tỏa, khung trong khung, tam giác vàng, đường tròn, chữ nhật vàng, chữ thập. Mẫu SVG được dựng bằng mã, không sao chép ảnh tham khảo vào sản phẩm.

**Nhịp Gemini:** xử lý từng ảnh tự động, không truyền video liên tục và không phải AI nhận diện từng frame. Mặc định tối đa một yêu cầu mỗi 12 giây (nhịp thực tế chậm hơn nếu server đặt hạn mức thấp), chỉ một yêu cầu đang chờ. Cảnh gần như không đổi được bỏ qua tối đa khoảng 45 giây. Lia sang cảnh khác sẽ bỏ gợi ý cũ khi phát hiện thay đổi đủ lớn. Tắt camera, rời trang, mất mạng hoặc tạm dừng AI sẽ ngừng gửi; tạm dừng được nhớ sau Chụp tiếp. Lỗi quota tạm nghỉ ít nhất 65 giây, lỗi khác tăng thời gian chờ. Key/model lỗi thì ngừng tự gọi đến khi tải lại trang sau khi sửa cấu hình.

Gemini chọn bố cục và một hành động chính, không bắt buộc ảnh khớp preset. Overlay trực tiếp là **đường căn bố cục** để người dùng thử; không phải đường bao nhận dạng vật thể hay tracking. Phát hiện cảnh đổi dựa trên ảnh nhỏ có giới hạn; người dùng vẫn cần tự đánh giá cảnh và gợi ý. Hạn mức Gemini là theo project/model và tài khoản, không được bảo đảm bởi giới hạn của ứng dụng.

## Chức năng khác

- Giao diện tiếng Việt, đen than phối cam ấm và xanh ngọc; font phục vụ tại chỗ.
- Camera trước/sau, crop 3:4, 4:3, 9:16, 1:1; chọn ảnh JPG/PNG/WebP.
- Ảnh tải từ thiết bị chỉ gửi khi bấm **AI gợi ý**, không tự gửi hàng loạt.
- Kết quả JSON được kiểm tra ở server; khóa Gemini chỉ ở server, không nằm trong frontend.
- Không có key vẫn dùng camera, các khung bố cục và tải ảnh; không làm giả kết quả Gemini.
- Giữ lựa chọn chế độ, tỷ lệ, camera và lưới khi Chụp tiếp. Tối đa bốn ảnh giữ tạm trong phiên.
- PWA cache giao diện, không cache API/ảnh người dùng; Gemini cần mạng.

## Phát triển bằng máy tính cấu hình vừa/nhẹ

Yêu cầu Node.js **22 trở lên**, npm; không cần Android Studio, giả lập hoặc GPU.

```bash
npm ci
cp .env.example .env
npm run dev
```

Windows: có thể sao chép `.env.example` thành `.env` trong VS Code. Điền key ở `.env` trên máy phát triển; file này đã bị Git bỏ qua.

- Frontend: http://localhost:5173; API: http://localhost:3001, có Vite proxy.
- Localhost trên máy tính khác với `http://192.168...` mở từ điện thoại: địa chỉ LAN HTTP thường không được cấp quyền camera.
- Cách thử Android đơn giản là deploy lên HTTPS như trên, hoặc dùng reverse proxy/chứng chỉ được điện thoại tin cậy. Không cần tắt bảo mật trình duyệt.
- GitHub Actions kiểm tra/build trên cloud sau khi đẩy code; có artifact frontend/server để tải về.

## Biến môi trường ở server

| Biến             | Ý nghĩa                                                    |
| ---------------- | ---------------------------------------------------------- |
| GEMINI_API_KEY   | Khóa Google AI Studio, không dùng biến VITE_*              |
| GEMINI_MODEL     | Model nhận ảnh/structured output tài khoản được phép dùng  |
| PORT             | Mặc định 3001; hosting có thể cấp port khác                |
| APP_ORIGIN       | Origin HTTPS chính thức nếu khác host hiện tại             |
| AI_TIMEOUT_MS    | Mặc định 25000; giới hạn 1–60 giây                         |
| AI_RATE_LIMIT    | Mặc định 6 lần/phút/IP                                     |
| TRUST_PROXY_HOPS | Mặc định 0; Render đặt 1. Chỉ thay khi biết cấu trúc proxy |
| NODE_ENV         | production trên hosting                                    |

SDK chính thức @google/genai, image input và structured output qua models.generateContent (vẫn được hỗ trợ). Không tự chuyển sang model đắt hơn khi lỗi.

## Build, kiểm tra và Docker

```bash
npm run check
npm start
```

`check`: TypeScript + unit/integration test + production build. Build tạo dist, dist-server và phiên bản cache PWA dựa trên nội dung tài nguyên.

```bash
docker build -t goc-dep-ai .
docker run --env-file .env -p 3001:3001 goc-dep-ai
```

Cần reverse proxy HTTPS khi dùng qua mạng; không đóng gói .env vào image. Docker/hosting chưa được chạy xác thực trong môi trường phát triển này.

## Kiểm thử và giới hạn

Xem [docs/TESTING.md](docs/TESTING.md) và [scripts/browser-check.py](scripts/browser-check.py). Test API dùng provider giả lập, không tiêu quota. Chưa có Gemini key để xác thực model thật; chưa thử trên Android vật lý.

- Camera/zoom/độ phân giải/chia sẻ phụ thuộc trình duyệt và thiết bị. ImageCapture có fallback video; không hứa HDR/chế độ đêm/ống kính như camera gốc.
- Ảnh giữ tạm tối đa bốn ảnh trong phiên; tải về trước khi đóng/tải lại trang. Không có kho ảnh đám mây.
- Hủy yêu cầu client không bảo đảm Gemini chưa tính phí; độ trễ tùy mạng/model.
- Rate limit hiện dùng bộ nhớ một process. Khi chạy nhiều instance cần store dùng chung; bổ sung kiểm soát truy cập/quota trước khi mở rộng. CORS không thay thế xác thực.
- Máy chủ ứng dụng không lưu ảnh/log ảnh. Dữ liệu gửi Google chịu điều khoản và gói API của Google; không khẳng định nhà cung cấp AI không lưu dữ liệu.
- Đường căn trực tiếp là mẫu bố cục. Tọa độ Gemini trên ảnh tĩnh là ước lượng, không phải phép đo cm/m/độ; ứng dụng không chấm điểm nhan sắc.

## Tài liệu

- [SDK Gemini](https://googleapis.github.io/js-genai/release_docs/index.html)
- [Model](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite)
- [Ảnh đầu vào](https://ai.google.dev/gemini-api/docs/image-understanding)
- [Structured output](https://ai.google.dev/gemini-api/docs/structured-output)
- [Bảo vệ key](https://ai.google.dev/gemini-api/docs/api-key)
- [Camera web](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- [Ghi nhận tài nguyên](ATTRIBUTIONS.md)
