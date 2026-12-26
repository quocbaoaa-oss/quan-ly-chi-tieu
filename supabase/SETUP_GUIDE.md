# Hướng Dẫn Bật Đồng Bộ Real-time 2 Vợ Chồng (Supabase + PWA)

Ứng dụng hiện hoạt động ở **2 chế độ**:
- **Offline (mặc định khi chưa cấu hình `.env`)**: Dữ liệu lưu trực tiếp trên `localStorage` của từng thiết bị, dùng được ngay không cần mạng.
- **Cloud Real-time (Supabase)**: 2 vợ chồng đăng nhập bằng email, ghép đôi qua **mã mời 6 ký tự**, mọi giao dịch/quỹ/danh mục/mục tiêu tự đồng bộ tức thì giữa 2 điện thoại.

---

## Bước 1: Tạo Project Supabase (Miễn phí)
1. Truy cập [supabase.com](https://supabase.com) và tạo một project mới.
2. Vào **SQL Editor** → tạo query mới → dán toàn bộ nội dung file [`supabase/schema.sql`](./schema.sql) → bấm **Run**.
3. Vào **Authentication → Providers → Email** (mặc định đã bật). Nếu muốn đăng nhập ngay không cần bấm link xác nhận email khi thử nghiệm, tạm tắt *Confirm email*.
4. Vào **Project Settings → API** và lấy 2 giá trị:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **anon public key**

---

## Bước 2: Điền biến môi trường `.env`
Copy file `.env.example` thành `.env` (ở thư mục gốc dự án) và điền:

```env
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

> Không commit file `.env` lên Git công khai. Khi deploy lên **Cloudflare Pages / Vercel**, hãy khai báo 2 biến này trong phần *Environment Variables* của dashboard.

---

## Bước 3: Deploy Web/PWA lên HTTPS
Chọn 1 trong 2 cách (đã có sẵn file `public/_redirects` và `vercel.json`):

### Cloudflare Pages
- Build command: `npm run build`
- Output directory: `dist`
- Thêm `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` trong **Settings → Environment variables**.

### Vercel
- Framework Preset: **Vite**
- Build command: `npm run build`
- Output directory: `dist`
- Thêm `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` trong **Settings → Environment Variables**.

---

## Bước 4: Ghép đôi 2 vợ chồng & Cài PWA
1. **Máy Chồng (hoặc Vợ):** Mở app → tab **Nhà mình** → **Đăng ký / Đăng nhập** → chọn **Tạo Nhà chung** → nhận **Mã mời 6 ký tự**.
   - Nếu đang có dữ liệu mẫu hoặc dữ liệu cũ trên máy, bấm **Đẩy dữ liệu máy lên Cloud**.
2. **Máy người còn lại:** Mở cùng URL → **Đăng ký / Đăng nhập** → chọn **Tham gia bằng mã mời** → nhập mã 6 ký tự.
3. **Cài lên màn hình chính:**
   - **iOS (Safari):** Chia sẻ → *Thêm vào Màn hình chính*.
   - **Android (Chrome):** Menu `⋮` → *Cài đặt ứng dụng*.

---

## Lưu ý bảo mật
- Mọi bảng đều đã bật **Row Level Security (RLS)**: chỉ thành viên cùng `household_id` mới xem/sửa được dữ liệu chung.
- Các ví/giao dịch đánh dấu `is_private = true` chỉ chủ sở hữu (`owner_user_id` / `created_by`) mới truy vấn được ngay ở tầng database.
