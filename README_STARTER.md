# LUCID Lite — Reference package
Giải nén trong workspace LUCID Lite mới; không giải nén đè lên file đang chỉnh.
- LUCID_Lite_MASTER_PROMPT.md: prompt hoàn chỉnh cho Antigravity Lead Agent.
- database/reference/: các SQL đã được xây dựng ở bước 2–10, chỉ dùng làm tài liệu tham chiếu. Bước 1 là khởi tạo project/schema và không có file trong gói này. Không tự chạy lại các DDL hoặc seed trên Supabase hiện có.
- database/reference/private/: SQL seed gốc chứa bcrypt hash của mật khẩu mẫu ngẫu nhiên đã bỏ. Giữ riêng, thêm thư mục vào .gitignore trước bất kỳ git add nào; tuyệt đối không commit raw seed/hash vào repo. Các mật khẩu không khôi phục được từ gói này.
- Bản test quyền bước 9 dùng v2, bản v1 lỗi identity không đóng gói.
- Bước 10 fix review timestamp + audit: chỉ user chạy fix trong Supabase SQL Editor nếu còn lỗi; audit read-only. Không có bằng chứng thực thi mới trong gói này; agent phải ghi query/output thực tế, không giả lịch sử.
- Đích: lucid-lite / hgcpnppywvycxjzfxnqr. Repo cũ/UAT/bucket cũ chỉ tham khảo read-only.
