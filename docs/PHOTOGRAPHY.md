# Nguyên tắc nhiếp ảnh và camera web

Tài liệu đối chiếu ngày 19/12/2026. Ứng dụng tuyển chọn và viết lại 15 nguyên tắc ngắn; không có một tập công thức đầy đủ bảo đảm mọi ảnh đều đẹp. Tên tác giả là ghi nhận nguồn, không phải sự bảo chứng cho ứng dụng.

| Nguồn chính                                                                                                                                                                               | Nội dung tham khảo trong ứng dụng                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [Diane Berkenfeld · Nikon — 5 Easy Composition Guidelines](https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/5-easy-composition-guidelines)                                | 1/3, đường chân trời, hướng nhìn và đường dẫn                                 |
| [Tamara Lackey · Nikon — When Center Composition Can Elevate a Portrait](https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/when-center-composition-can-elevate-a-portrait) | Thử đặt chân dung giữa khung có chủ đích                                      |
| [Corey Rich & Dave Black · Nikon — Top 10 Photo Tips for Better Images](https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/top-10-photo-tips-for-better-images)             | Quan sát hậu cảnh, thử gần hơn, đơn giản hóa khung                            |
| [Nikon — Creatively Photographing Objects Up Close](https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/creatively-photographing-objects-up-close)                           | Chủ thể rõ, đổi điểm nhìn khi chụp đồ vật                                     |
| [Tom Bol · Nikon — The Composition Triangle](https://www.nikonusa.com/learn-and-explore/c/ideas-and-inspiration/the-composition-triangle)                                                 | Khung trong khung; kỹ thuật, thiết kế và ý định kể chuyện                     |
| [Alex Webb · Magnum — The Suffering of Light](https://www.magnumphotos.com/arts-culture/alex-webb-the-suffering-of-light/)                                                                | Thực hành dùng nhiều lớp, ánh sáng và màu; ứng dụng rút ra gợi ý thử nghiệm   |
| [Henri Cartier-Bresson · Magnum — Principles and Practice](https://www.magnumphotos.com/theory-and-practice/henri-cartier-bresson-principles-practice/)                                   | Quan hệ giữa hình học, cử chỉ và khoảnh khắc                                  |
| [The Ansel Adams Gallery — Timeline](https://www.anseladams.com/pages/ansel-adams-timeline)                                                                                               | Khái niệm hình dung kết quả trước khi chụp; gợi ý hỏi điều muốn giữ trong ảnh |

`shared/photography.ts` giữ nội dung và liên kết nguồn; `server/prompt.ts` cung cấp nội dung này làm ngữ cảnh cho Gemini. Model được yêu cầu chỉ chọn tối đa hai nguyên tắc liên quan đến cảnh thật, tránh ép mọi ảnh vào 1/3 hoặc tỷ lệ vàng. Đây là chỉ dẫn khi suy luận, không phải huấn luyện model bằng ảnh của các tác giả. Không thu thập tác phẩm hoặc giả giọng/phong cách riêng của tác giả.

12 khung SVG là công cụ thử bố cục. Nhận hình tại máy xác định vị trí mặt/người và một số nhãn đồ vật, không hiểu đầy đủ giá trị nghệ thuật. Khi không nhận được vật, lớp gợi ý nhanh dựa trên độ sáng/cạnh tương phản; không giả nhận được mọi đường chữ S, xoắn ốc, đường chân trời hoặc cảnh vật. Gemini có thể bổ sung nhận xét theo khung gửi lên nhưng vẫn có thể sai.

## Cách tích hợp camera điện thoại

Ứng dụng xin quyền bằng `getUserMedia` trên HTTPS, lấy video từ camera thật, phân tích khung được crop đúng tỷ lệ và vẽ các lớp hướng dẫn riêng. Chạm chọn người/đồ vật hoặc khoanh vùng không đồng nghĩa với điều khiển lấy nét tự động của camera.

Theo [W3C MediaStream Image Capture](https://www.w3.org/TR/image-capture/), ứng dụng đọc khả năng và settings của track, rồi dùng `applyConstraints` cho zoom được thiết bị cho phép. Trình duyệt, hệ điều hành và camera quyết định tính năng được cung cấp. Giá trị zoom không chứng minh đó là zoom quang học; ứng dụng không tự gán một mức zoom cho ống kính cụ thể.

Ứng dụng chỉ hiện điều khiển zoom khi có cả khoảng khả năng và mức zoom đọc được. Sau thao tác, mức hiển thị lấy từ settings; lỗi áp dụng không biến thành mức zoom giả. Khi không hỗ trợ, hướng dẫn chỉ đề nghị thay đổi khoảng cách. Người dùng quyết định bấm áp dụng; Gemini không tự gọi API camera.

Web không vẽ lớp AI trong giao diện Camera gốc của Samsung/Xiaomi/Pixel. Lối vào camera gốc là input file với gợi ý `capture=environment`, hành vi tùy thiết bị. Độ phân giải, chế độ chụp ảnh qua ImageCapture, HDR và việc đổi ống kính phải được kiểm tra trên điện thoại thật; Chromium mô phỏng không xác nhận được các khả năng phần cứng đó.
