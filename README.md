# Góc Đẹp AI

**Mỗi khoảnh khắc, một góc đẹp.** Web app tiếng Việt mở thẳng camera toàn màn hình, tự gợi ý bố cục cho người, đồ vật, nhóm người và phong cảnh. Chạm chọn điểm nhấn, nhận hướng dẫn zoom/khoảng cách ngay trên khung ngắm. Chạy bằng Chrome Android, có thể thêm vào màn hình chính.

## Triển khai HTTPS để mở trên điện thoại

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/HungNguyen3205/Camera_Ai_Spchup)

1. Mở nút Deploy, kết nối GitHub và chọn repository này. Blueprint `render.yaml` phục vụ cả giao diện và API.
2. Nhập **GEMINI_API_KEY trong dashboard hosting**, không gửi vào chat hay commit lên Git.
3. Kiểm tra **GEMINI_MODEL** theo quyền truy cập của tài khoản, mặc định `gemini-3.1-flash-lite` (đối chiếu tài liệu ngày 18/12/2026).
4. Sau khi deploy, mở URL **HTTPS** được hosting cung cấp trên Android; cho phép Camera. Ứng dụng mở ở Tự động; không cần chọn Người/Vật/Phong cảnh.
5. Trong menu Chrome, chọn Thêm vào màn hình chính/Cài đặt ứng dụng nếu có.

Blueprint chọn Render Free nếu tài khoản còn đủ điều kiện; kiểm tra chính sách gói trước khi xác nhận. Hosting và quota Gemini có thể phát sinh phí khi vượt hạn mức; không bảo đảm miễn phí vô hạn. **GitHub Pages không chạy được backend bảo vệ API key của dự án này.**

## Camera chính toàn màn hình — phiên bản 1.3

- Mở link HTTPS trong Chrome Android, cấp quyền Camera. Giao diện chính là khung ngắm, mặc định **Tự động**, tỷ lệ **Toàn màn hình** theo kích thước thực tế; không còn màn chọn Người/Vật.
- Chạm vào người hoặc đồ vật được nhận để khóa chủ thể. Nhiều người được gộp thành nhóm; có thể chạm từng người hoặc dùng **Cả nhóm**. Việc gộp dựa trên những người đang được model nhìn thấy, không bảo đảm đã thấy mọi người bị khuất/cắt ngoài ảnh.
- Kéo để khoanh vùng vật chưa nhận được. Vùng này được ghi là **chưa xác định**, để Gemini xem thêm; đây là vùng cố định, cần chọn lại khi lia máy hoặc thay đổi zoom.
- Khóa chủ thể dùng liên kết hình học giữa các lượt nhận. Mất dấu thì ứng dụng yêu cầu chọn lại, không tự chọn người lớn nhất thay thế. Đây không phải nhận danh tính hay theo dõi lại người đã đi khuất.
- Các nút kính lúp, thanh trượt và chụm hai ngón điều khiển camera qua `MediaStreamTrack.applyConstraints` khi track cung cấp khả năng zoom và mức hiện tại. Đọc lại settings sau thao tác; không phóng CSS để giả zoom. Không tự hứa có 0.5×, camera siêu rộng hoặc zoom quang học.
- AI đề nghị mở rộng/thu hẹp khung hoặc tiến/lùi. Chạm **Thử…** để áp dụng mức zoom có hỗ trợ; AI không tự thay đổi camera. Nếu camera không cho zoom hoặc đã tới giới hạn, dùng hướng dẫn đổi khoảng cách. Di chuyển máy mới thay đổi phối cảnh; zoom chỉ đổi cách lấy khung.
- Thẻ hướng dẫn chỉ đưa **một việc** mỗi lúc, theo thứ tự ánh sáng → khoảng cách → vị trí → giữ máy yên. Lệnh vị trí nói cách di chuyển máy (đưa sang trái/phải, nâng/hạ); trên khung có vòng đích "Đặt … vào đây", đường chấm từ chủ thể tới vòng đích và vệt sáng ở mép phía cần đưa máy. Vòng quanh nút chụp sáng dần theo mức khớp và chuyển xanh khi đã cân; lời chỉ đổi khi trạng thái mới giữ khoảng 0,6 giây, để một khung nhận hình bị rơi không làm hướng dẫn nhảy. Mẫu bố cục giữ thủ công không được báo là "đã đẹp" vì không đo được mục tiêu.
- Nút **Mở camera gốc để lấy ảnh** là lời gợi ý cho trình duyệt mở trình chọn/chụp ảnh của hệ thống. Web không chèn lớp hướng dẫn AI vào ứng dụng Camera mặc định của hãng.

## Nhận hình và gợi ý ngay trên thiết bị

1. Camera mở ngay ở **Tự động**. Không cần chọn loại chủ thể hoặc kiểu chụp.
2. Lần đầu website tải bộ nhận hình khoảng 20 MB (dung lượng tài nguyên chưa nén). Sau khi sẵn sàng, MediaPipe BlazeFace và EfficientDet-Lite0 chạy trong Web Worker, xử lý ảnh ngay trên điện thoại. Không cần Gemini key cho phần này.
3. Khung nhận người/khuôn mặt/đồ vật/nhóm, dấu đặt chủ thể và hướng dẫn căn ảnh cập nhật theo từng lượt xử lý tại máy. Không có chu kỳ chờ 12 giây cho phần hướng dẫn này. Bộ lập lịch hướng tới tối đa khoảng 8 lượt/giây, tự giảm nhịp theo thời gian suy luận; đây là mục tiêu điều phối, không cam kết FPS/độ trễ trên mọi Android.
4. Không cần chạm chọn: khi model không nhận được người/vật, ứng dụng tự đọc cấu trúc cảnh từ ảnh thu nhỏ: điểm nổi bật theo tương phản sáng/màu, đường chân trời (kể cả sườn núi, hàng cây), điểm hội tụ của các đường dẫn, đường chéo, độ đối xứng và khung viền. Đây là heuristic ảnh, không phải model đánh giá thẩm mỹ; có thể nhận sai với cảnh rối.
5. Bố cục được chọn theo cảnh trong đủ **12 mẫu**, không chỉ 1/3: nhóm 3+ người → tam giác; 2 người → cân giữa; khuôn mặt nghiêng → lệch một bên, chừa khoảng trống phía trước mặt (theo vị trí mũi so với mắt); đường hội tụ → đường tỏa; đường chéo → đường chéo/tam giác vàng; cảnh đối xứng → chữ thập; chân trời → đặt trên đường 1/3 (bầu trời ít chi tiết thì chân trời cao, ngược lại thì thấp). Dải **3 bố cục gợi ý** phía trên thẻ hướng dẫn cho phép chạm thử; mỗi mẫu có điểm đặt riêng nên mẫu được chọn cũng được đo và báo "Đẹp rồi". Có thể lật hướng hoặc ẩn đường căn.
6. Hướng dẫn mỗi lúc một việc: ánh sáng → **cầm máy cho thẳng** (thước cân bằng từ cảm biến trọng lực, chỉ hiện khi máy nghiêng) → **hạ máy ngang tầm mắt** khi camera sau chĩa xuống người → khoảng cách → vị trí → giữ yên. Mỗi lời chỉ kèm lý do ngắn; khi đã cân, thẻ đưa một **mẹo chiều sâu** (tiền cảnh, đứng xa phông nền, chụp chéo 45°…). Cảm biến nghiêng dùng `devicemotion`, có trên Chrome Android qua HTTPS; trình duyệt không cung cấp thì bước này được bỏ qua.
7. Chụp và tải JPEG hoặc chia sẻ. Ảnh xuất giữ đúng crop/lật gương như preview, không có hộp nhận dạng hay chữ hướng dẫn.

Nhận hình tại máy tự hoạt động sau quyền camera, không gửi ảnh đến Google/máy chủ ứng dụng. Chỉ lấy một khung đang mới, không xếp hàng video cũ; các kết quả khác cảnh, khác crop, quá chậm hoặc thuộc camera đã đóng bị loại. Rời trang dừng camera và suy luận; mở lại dùng lại worker đã tải trong một khoảng thời gian để không tải model sau mỗi tấm ảnh.

Model và WASM được phục vụ **cùng origin** của website, không tải từ CDN của bên thứ ba trong lúc dùng. Build tải model từ kho Google chính thức, kiểm tra SHA-256 và sao chép WASM từ SDK đã ghim phiên bản. Service worker chỉ cache các file model/runtime trong danh sách cố định, tải khi cần, tách khỏi cache giao diện. Sau khi các tài nguyên đã được cache, phần nhận hình có thể chạy ngoại tuyến. Lần đầu chưa có model, tải lỗi hoặc thiết bị không hỗ trợ sẽ có fallback đường căn ảnh và nút thử tải lại.

Bộ mẫu: 1/3, xoắn ốc vàng, đường chéo, kim tự tháp, chữ S, chữ L, đường tỏa, khung trong khung, tam giác vàng, đường tròn, chữ nhật vàng, chữ thập. Mẫu SVG được dựng bằng mã. AI tại máy nhận vị trí chủ thể và hỗ trợ căn ảnh, không nhận danh tính hoặc chấm điểm nhan sắc; hướng dẫn vẫn là tham khảo.

## Gemini bổ sung (tùy chọn)

**Bật Gemini bổ sung** nếu muốn nhận xét chi tiết về ánh sáng, bố cục và zoom/khoảng cách ngoài hướng dẫn tại máy. Ảnh gửi kèm vùng chủ thể đã chọn, các hộp thành viên nhóm và khả năng/mức zoom hiện tại để Gemini ưu tiên đúng điểm nhấn. Không tự điều khiển zoom theo lời model; mức đề xuất được giới hạn theo camera thực tế. Ảnh chỉ được tự gửi sau lần đồng ý riêng cho tính năng này; đồng ý gửi ảnh thủ công trước đây không thay thế quyền gửi định kỳ. Người dùng có thể tắt bất cứ lúc nào.

Nhịp Gemini vẫn mặc định không nhanh hơn 12 giây/lần, chỉ một yêu cầu đang chờ và bỏ qua cảnh ít thay đổi; phần nhận hình tức thời phía trên hoạt động độc lập. Gemini không quyết định nhịp cập nhật khung hướng dẫn chính; bố cục Gemini đề xuất xuất hiện như lựa chọn bổ sung có thể chạm để thử. Lỗi quota nghỉ ít nhất 65 giây, lỗi key/model ngừng gọi đến khi sửa và tải lại. Hạn mức Google phụ thuộc model/tài khoản/project, không được bảo đảm bởi hạn mức ứng dụng.

Ảnh tải từ thiết bị chỉ được gửi Gemini khi bấm **AI gợi ý**. Với camera, có thể mở bảng gợi ý rồi bấm **Phân tích khung hiện tại** để nhận xét thủ công; kết quả này chỉ hiện trong bảng cho khung đã phân tích. Camera/nhận hình tại máy vẫn dùng được khi không có key, mất mạng (nếu model đã cache) hoặc Gemini chưa phản hồi.

## Nguyên tắc nhiếp ảnh có nguồn

Có **15 nguyên tắc được biên soạn từ 8 nguồn** của Nikon, Magnum Photos và The Ansel Adams Gallery, gắn với thực hành của Tamara Lackey, Corey Rich, Dave Black, Tom Bol, Alex Webb, Henri Cartier-Bresson và Ansel Adams. Mở **Tùy chọn → Cảm hứng nhiếp ảnh** để đọc và xem nguồn. Nội dung được đưa vào chỉ dẫn Gemini và liên kết với gợi ý liên quan; không phải huấn luyện lại model.

Đây là tuyển chọn về chủ thể, khoảng trống, đường dẫn, hậu cảnh, hình học, nhiều lớp và khoảnh khắc; không phải tất cả công thức nhiếp ảnh. Không sao chép ảnh tác phẩm, không nhận bảo chứng của các tác giả, không cam kết mọi ảnh đều đẹp/độc đáo. Chi tiết tại [docs/PHOTOGRAPHY.md](docs/PHOTOGRAPHY.md).

## Chức năng khác

- Giao diện tiếng Việt, đen than phối cam ấm và xanh ngọc; font phục vụ tại chỗ.
- Camera trước/sau, Toàn màn hình và crop 3:4, 4:3, 9:16, 1:1; chọn ảnh JPG/PNG/WebP.
- Ảnh tải từ thiết bị chỉ gửi khi bấm **AI gợi ý**, không tự gửi hàng loạt.
- Kết quả JSON được kiểm tra ở server; khóa Gemini chỉ ở server, không nằm trong frontend.
- Không có key vẫn dùng camera, các khung bố cục và tải ảnh; không làm giả kết quả Gemini.
- Giữ tỷ lệ, hướng camera, mẫu bố cục và lưới khi Chụp tiếp. Tối đa bốn ảnh giữ tạm trong phiên.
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

Xem [docs/TESTING.md](docs/TESTING.md), [scripts/browser-check.py](scripts/browser-check.py) và [scripts/browser-vision-check.py](scripts/browser-vision-check.py). Test API dùng provider giả lập, không tiêu quota. Chưa có Gemini key để xác thực model thật; chưa thử trên Android vật lý.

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
- [MediaPipe Object Detector](https://developers.google.com/edge/mediapipe/solutions/vision/object_detector)
- [Ghi nhận tài nguyên](ATTRIBUTIONS.md)
