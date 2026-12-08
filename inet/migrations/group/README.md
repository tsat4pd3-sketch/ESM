# migration ของระบบกรุ๊ป (ลงเฉพาะฐาน INET · ห้ามลง Supabase)

- ทุกไฟล์รันซ้ำได้ไม่พัง (copy ฐานจาก Supabase มาใหม่ = ต้องรันใหม่ทั้งชุด)
- ชื่อไฟล์ `YYYYMMDD[a-z]_<เรื่อง>_<main|dr|both>.sql` (เรียงตามลำดับที่ต้องรัน) · ย้อน = `….rollback_<…>.sql` · ทุกไฟล์ต้องตรวจ `current_database()` (มีด่าน) · รันผ่าน Job ดึงไฟล์จาก GitHub (ตรึง commit + sha256) แบบ `openshift/db-setup-job/3-run-from-git.yaml`
- 📄 `docs/modules/group-platform.md`
- เทสต์ด้วย Postgres จำลอง (PGlite) → `tests/test-grp.mjs` (รันมือ · วิธีรันอยู่หัวไฟล์)
