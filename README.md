# Nhà Bảo & Oanh — Quản Lý Chi Tiêu Gia Đình (Web/PWA)

Ứng dụng Web/PWA quản lý chi tiêu dành cho gia đình 2 vợ chồng theo phong cách **Bright & Fresh Family FinTech**, xây dựng bằng **Vite + React + TypeScript + Tailwind CSS v4 + Lucide Icons**.

## Tính năng chính

- **Tổng quan (Dashboard):**
  - Bộ chọn kỳ `< Tháng / Quý / Năm >` kèm `%` so sánh với kỳ liền trước.
  - Chuyển góc nhìn `Cả nhà | Quỹ chung | Của tôi` và chuyển đổi người dùng `Chồng | Vợ`, nút ẩn/hiện số dư.
  - Thẻ Hero **Tổng hợp tồn quỹ** tách bạch từng ví/quỹ.
  - 3 thẻ tóm tắt ngang **`Thu | Chi | Đầu tư`**, chạm vào để mở chi tiết khoản mục (có chấm màu danh mục và **Đầu tư 2 chiều**: Mua vào / Rút vốn & Chốt lời).
- **Ghi nhanh / Sửa / Xóa giao dịch (4 tab):**
  - `Chi | Thu | Đầu tư (2 chiều) | Chuyển quỹ nội bộ` (không làm phình tổng Thu/Chi).
  - Bàn phím số tích hợp phím `000`, chọn người thực hiện (`Chồng | Vợ`), chọn ngày, đánh dấu **Chi hộ quỹ chung**.
  - Chạm vào bất kỳ giao dịch nào để sửa hoặc xóa (tự động hoàn tác và đồng bộ lại số dư các quỹ).
- **Sổ ghi giao dịch:** Tìm kiếm tức thì, lọc theo người/loại/chi hộ, **nhóm theo ngày** kèm tổng ròng.
- **Kế hoạch & Mục tiêu:** Ngân sách tháng tính động 100% từ hạn mức gắn trong **Danh mục Chi** + Hũ mục tiêu tiết kiệm chung (tạo mới, nạp thêm, xóa).
- **Nhà mình & Đối soát:**
  - Tỷ lệ đóng góp Quỹ chung giữa 2 vợ chồng.
  - **Đối soát hoàn tiền Chi hộ 2 chiều khép kín**: xác nhận hoàn tiền sẽ tự động sinh giao dịch `Chuyển quỹ` từ `Quỹ chung` về ví riêng của Chồng/Vợ và cập nhật số dư thật.
  - Quản lý quỹ/ví, **Xuất Excel (CSV UTF-8)**, **Sao lưu / Khôi phục JSON**, đặt lại dữ liệu mẫu.
- **Quản lý Danh mục:** 3 tab `Thu | Chi | Đầu tư`, thêm mới, bật/ẩn, xóa, **sửa inline** (tên đồng bộ toàn bộ lịch sử, màu sắc, phạm vi, hạn mức tháng).
- **Hỗ trợ PWA:** Có `manifest.webmanifest`, `icon.svg`, và Service Worker (`sw.js`) để cài lên màn hình chính điện thoại và dùng offline. Dữ liệu hiện lưu cục bộ bằng `localStorage`.

## Cấu trúc thư mục

```text
├── public/
│   ├── icon.svg
│   ├── manifest.webmanifest
│   └── sw.js
├── src/
│   ├── components/
│   │   ├── CategoriesView.tsx
│   │   ├── FamilyView.tsx
│   │   ├── HistoryView.tsx
│   │   ├── OverviewView.tsx
│   │   ├── PeriodBar.tsx
│   │   ├── PlanView.tsx
│   │   ├── TransactionModal.tsx
│   │   └── TransactionRow.tsx
│   ├── data/seed.ts
│   ├── store/useFinanceStore.ts
│   ├── types/finance.ts
│   ├── utils/
│   │   ├── format.ts
│   │   └── period.ts
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── dist/                   # Bản build tĩnh sẵn sàng deploy
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Lưu ý khi phát triển local (Google Drive)

> Thư mục dự án hiện nằm trên ổ ảo **Google Drive (`G:\My Drive\...`)**, nơi `npm install` có thể lỗi `TAR_ENTRY_ERROR` / `EBADF` khi giải nén hàng nghìn file nhỏ vào `node_modules`.
> Khi muốn chạy dev server hoặc sửa code, hãy **copy toàn bộ thư mục dự án (không cần `node_modules`) sang ổ cục bộ như `C:\Projects\quan-ly-chi-tieu` hoặc `D:\Projects\quan-ly-chi-tieu`**.

## Cách chạy & Build (Windows PowerShell)

Nếu PowerShell chặn `npm.ps1`, dùng `npm.cmd`:

```powershell
# Cài thư viện (trên ổ cục bộ C:\ hoặc D:\)
npm.cmd install

# Chạy môi trường phát triển
npm.cmd run dev

# Kiểm tra TypeScript và build bản production ra dist/
npm.cmd run build

# Xem thử bản production
npm.cmd run preview
```

## Triển khai & cài PWA lên điện thoại

1. Đưa thư mục `dist/` (hoặc push mã nguồn) lên **Vercel**, **Cloudflare Pages**, hoặc **Netlify** để có HTTPS.
2. Mở URL trên điện thoại:
   - **iOS (Safari):** Chia sẻ → *Thêm vào Màn hình chính*.
   - **Android (Chrome):** Menu `⋮` → *Cài đặt ứng dụng* / *Thêm vào Màn hình chính*.
