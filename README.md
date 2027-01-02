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
- Provides a modern 2-tab popup with Hero Power Ring, playback speed chips (`0.5×–2.0×`), PiP toggle, Auto-Scroll, and Clean Mode (both optional, off by default).
- Runs only on `https://*.tiktok.com/*` with zero background `service_worker`, and strictly isolates storage writes inside the `ISOLATED` content script (no `MAIN`-world storage spoofing).

**Search terms:** keep TikTok playing in background, TikTok background play Chrome extension, TikTok audio background tab.

## Tính năng & bản vá chính (v3.1.0)

- **Tối ưu hiệu năng & an toàn (`v3.1.0`):** xóa đọc chết `sessionStorage.__ttbg_cfg` ở `page-hook.js` (ngăn trang web tự tắt trộm lá chắn), bỏ `Array.from`, đưa kiểm tra O(1) lên trước `querySelectorAll('video')` (giảm `1.000 → 0` lượt quét giữa clip), thêm kiểm `sender.id` và giữ `DEFAULT_CFG` khi key storage bị xóa.

- Chặn cơ chế tự ép tạm dừng video khi ẩn tab/chuyển cửa sổ trong 1,8 giây đầu, vẫn giữ Pause thủ công & phím media/SMTC.
- **Mới ở `v3.0`:** chỉnh tốc độ phát **`0.5×–2.0×`** (phím `[` / `]` / `R`), cửa sổ nổi **PiP** (`P`), **Tự cuộn video kế tiếp** (tắt mặc định) và **Chế độ gọn mắt** (`C`, tắt mặc định), bảng báo nhỏ gọn 950ms trong Shadow DOM đóng và popup 2 tab mới với vòng công tắc trung tâm.
- **Gia cố bảo mật (`v3.0.1`):** đóng hẳn ranh giới `MAIN ↔ ISOLATED` (dời phím tắt, Tự cuộn, Chế độ gọn, PiP và HUD sang `bridge.js` cô lập; bỏ hoàn toàn `SYNC_CFG` và đọc `sessionStorage.__ttbg_cfg` ở tầng cô lập; giới hạn tần suất `HOOK_READY`; đổi `reqId` sang mã ngẫu nhiên).
- Chỉnh chuẩn Tự cuộn (bỏ bộ chọn rộng dễ bấm nhầm `down`/`tiếp`, chờ 150ms sau `ArrowDown` rồi mới cuộn dự phòng, mở rộng cửa sổ nhận video lặp theo tốc độ `2×`), ép kiểu số chặt cho `playbackRate`, chặn vòng lặp `ratechange` (5 lần/2 giây) và bỏ qua phím tắt khi đang gõ tiếng Việt (`isComposing`) hoặc trong ô tìm kiếm.

## Cài đặt

1. Tải hoặc clone thư mục này về máy.
2. Mở `chrome://extensions/` và bật **Chế độ dành cho nhà phát triển**.
3. Chọn **Tải tiện ích đã giải nén** → chọn thư mục chứa `manifest.json`.
4. Tải lại (`F5`) tab `tiktok.com` đang mở.

Xem thêm [HUONG_DAN_SU_DUNG.txt](./HUONG_DAN_SU_DUNG.txt).

## Giấy phép

Phát hành theo giấy phép [MIT](./LICENSE).
