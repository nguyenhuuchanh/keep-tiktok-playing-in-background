# Keep TikTok Playing in Background (TikTok Background Play)

Tiện ích Chrome (Manifest V3) giúp video TikTok trên web tiếp tục phát khi chuyển sang tab khác, không cần `service_worker`.

## Giao diện thực tế

<p align="center">
  <img src="docs/images/popup-active.png" alt="Popup TikTok Background Play khi mở tiktok.com" width="310" />
  &nbsp;&nbsp;
  <img src="docs/images/popup-other.png" alt="Popup TikTok Background Play ngoài tiktok.com" width="310" />
</p>

*Ảnh chụp trực tiếp từ popup chạy trong Chrome với trạng thái giả lập cục bộ cho tab TikTok và tab thường (không lộ tài khoản hay lịch sử xem).*

## What it does

- Keeps TikTok web videos playing when you switch to background tabs or other windows.
- Prevents false auto-pause events while keeping manual pause, media keys, and tab-return behavior working properly.
- Provides a simple popup showing playback state, muted status, blocked auto-pause count, and a one-click unmute button.
- Only runs on TikTok pages (`https://*.tiktok.com/*`) with no background `service_worker`.

**Search terms:** keep TikTok playing in background, TikTok background play Chrome extension, TikTok audio background tab.

## Tính năng & bản vá chính (v2.0.1)

- Chặn cơ chế tự ép tạm dừng video khi ẩn tab hoặc chuyển cửa sổ trong 1,8 giây đầu, vẫn giữ khả năng bấm Pause bình thường từ người dùng hoặc phím media/SMTC.
- Không coi phím bổ trợ/tổ hợp chuyển tab (`Ctrl`, `Alt`, `Meta`, `Shift`) là thao tác dừng video; tự hạ cờ chặn ngay khi quay lại tab để tránh phát chồng 2 video.
- Chỉ đếm số lần chặn khi video đang phát thật (`!video.paused`), không chặn sự kiện rời/đóng trang (`pagehide`) và khôi phục đúng sự kiện `visible` sau khi tắt rồi bật lại lúc tab đang ẩn.
- Hiển thị trạng thái trực tiếp trong popup (đang phát, tắt tiếng, số lần chặn tự dừng), nút bật tiếng 1 chạm (có báo nếu trình duyệt chặn tự phát tiếng) và nhắc **"Mở tiktok.com để dùng"** trên các tab ngoài TikTok.
- Chỉ hoạt động trên phạm vi `https://*.tiktok.com/*`, yêu cầu `minimum_chrome_version: "111"` và kiểm tra chặt `event.origin` giữa script trang và script cô lập.

## Cài đặt

1. Tải hoặc clone thư mục này về máy.
2. Mở `chrome://extensions/` và bật **Chế độ dành cho nhà phát triển**.
3. Chọn **Tải tiện ích đã giải nén** → chọn thư mục chứa `manifest.json`.
4. Tải lại (`F5`) tab `tiktok.com` đang mở.

Xem thêm [HUONG_DAN_SU_DUNG.txt](./HUONG_DAN_SU_DUNG.txt).

## Giấy phép

Phát hành theo giấy phép [MIT](./LICENSE).
