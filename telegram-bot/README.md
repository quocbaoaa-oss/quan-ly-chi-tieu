# Bot Telegram Ví Đôi v2.0 (Phân loại 4 tài khoản & Chống trùng 3 tầng)

Bot Telegram chạy Node.js 18+ thuần (không cần `npm install`), tự động đọc ảnh chụp biến động số dư bằng **Gemini Vision AI**, phân loại chuẩn **4 tài khoản gia đình**, chống ghi chép trùng lặp và đồng bộ 2 chiều mã hóa **E2EE** với WebApp [quan-ly-chi-tieu](https://quocbaoaa-oss.github.io/quan-ly-chi-tieu/).

## 4 Tài khoản chuẩn

| Mã ví | Tên hiển thị | Chủ sở hữu | Quy tắc phân loại tự động |
| :--- | :--- | :--- | :--- |
| `timo` | **Tài khoản Timo** | Ví chung (2 vợ chồng) | Mọi ảnh/tin nhắn có `Timo` / `BVBank` |
| `mb_him` | **MB Chồng (*9999)** | Chồng (Quốc Bảo) | Ảnh/tin nhắn từ **Tele Quốc Bảo** (hoặc caption ghi `chồng`/`bảo`) |
| `mb_her` | **MB Vợ (*9999)** | Vợ (Hoàng Oanh) | Ảnh/tin nhắn từ **Tele Hoàng Oanh** (hoặc caption ghi `vợ`/`oanh`) |
| `credit_her` | **Thẻ tín dụng (Vợ)** | Vợ | Mọi ảnh/tin nhắn có `Thẻ tín dụng` / `Visa` / `Mastercard` / `JCB` |

## Chống ghi chép trùng lặp 3 tầng

1. **Tầng 1 (Mã tham chiếu):** Trùng `wallet + refCode` (không phân biệt người gửi → chặn trùng tuyệt đối khi cả 2 vợ chồng cùng chụp 1 giao dịch `Tài khoản Timo`).
2. **Tầng 2 (Thời gian chính xác):** Trùng `wallet + date + txTime (HH:mm) + kind + amount`.
3. **Tầng 3 (Nội dung tương đồng):** Trùng `wallet + date + kind + amount + 24 ký tự đầu tiêu đề`.

## Cài đặt & Chạy

1. Copy `.env.example` → `.env`, điền:
   - `TELEGRAM_BOT_TOKEN` (từ `@BotFather`)
   - `FAMILY_CODE` và `FAMILY_PIN` (nhập trùng với thẻ **Bot Ví Đôi** trên WebApp — nên đổi mã riêng)
   - `GEMINI_API_KEY` (từ Google AI Studio để đọc ảnh biến động số dư)
2. Khởi chạy:
   - **Node.js:** `node bot.js`
   - **Docker:** `docker compose up -d --build`
3. Bot **tự nhận diện người gửi qua tên Telegram** (**Quốc Bảo** → `MB Chồng *9999`, **Hoàng Oanh** → `MB Vợ *9999`). Nếu muốn chỉnh thủ công:
   - Chồng: `/role chong`
   - Vợ: `/role vo`
4. Chụp ảnh biến động số dư gửi vào chat → kiểm tra bảng duyệt → bấm **✅ Xác nhận lưu** (hoặc đổi nhanh sang 1 trong 4 ví bằng 1 chạm).
