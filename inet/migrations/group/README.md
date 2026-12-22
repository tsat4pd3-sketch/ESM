# migration ของระบบกรุ๊ป (ลงเฉพาะฐาน INET · ห้ามลง Supabase)

- ทุกไฟล์รันซ้ำได้ไม่พัง (copy ฐานจาก Supabase มาใหม่ = ต้องรันใหม่ทั้งชุด)
- ชื่อไฟล์ `YYYYMMDD[a-z]_<เรื่อง>_<main|dr|both>.sql` (เรียงตามลำดับที่ต้องรัน) · ย้อน = `….rollback_<…>.sql` · ทุกไฟล์ต้องตรวจ `current_database()` (มีด่าน) · รันผ่าน Job ดึงไฟล์จาก GitHub (ตรึง commit + sha256) แบบ `openshift/db-setup-job/3-run-from-git.yaml`
- 📄 `docs/modules/group-platform.md`
- เทสต์ด้วย Postgres จำลอง (PGlite) → `tests/test-grp.mjs` (รันมือ · วิธีรันอยู่หัวไฟล์)
- 🔀 **22/12/2026 ฐานเดียว:** ฐาน DR รวมเข้า `thai_summit_esm` แล้ว ⇒ ทุกไฟล์รันที่ `thai_summit_esm` ที่เดียว (`_both` = ชื่อเดิม ไม่ได้แปลว่ารัน 2 ฐาน) · `thai_summit_2` = ทางถอย ห้ามรัน (ด่าน `appPlatformGate`) · `20261207_*` เลิกใช้ → `20261223a` · เทสเพิ่ม `tests/test-close-anon-merged.mjs`
