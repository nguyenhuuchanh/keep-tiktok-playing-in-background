# TikTok Background Play

Tiện ích Chrome (Manifest V3) giúp video TikTok trên web tiếp tục phát khi chuyển sang tab khác, không cần `service_worker`.

## Tính năng chính (v2.0.0)

- Chặn cơ chế tự ép tạm dừng video khi ẩn tab hoặc chuyển cửa sổ trong 1,8 giây đầu, vẫn giữ khả năng bấm Pause bình thường từ người dùng hoặc phím media/SMTC.
- Hiển thị trạng thái video trực tiếp trong popup (đang phát, tắt tiếng, số lần đã chặn tự dừng) kèm nút bật tiếng 1 chạm.
- Chỉ hoạt động trên phạm vi `https://*.tiktok.com/*` và kiểm tra chặt `event.origin` giữa script trang và script cô lập.

## Cài đặt

1. Tải hoặc clone thư mục này về máy.
2. Mở `chrome://extensions/` và bật **Chế độ dành cho nhà phát triển**.
3. Chọn **Tải tiện ích đã giải nén** → chọn thư mục chứa `manifest.json`.
4. Tải lại (`F5`) tab `tiktok.com` đang mở.

Xem thêm [HUONG_DAN_SU_DUNG.txt](./HUONG_DAN_SU_DUNG.txt).

## Giấy phép

Phát hành theo giấy phép [MIT](./LICENSE).
