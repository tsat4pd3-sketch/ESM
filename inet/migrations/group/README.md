# migration ของระบบกรุ๊ป (ลงเฉพาะฐาน INET · ห้ามลง Supabase)

- ทุกไฟล์รันซ้ำได้ไม่พัง (copy ฐานจาก Supabase มาใหม่ = ต้องรันใหม่ทั้งชุด)
- ชื่อไฟล์ `YYYYMMDD_<เรื่อง>_<main|dr>.sql` · รันผ่าน Job ดึงไฟล์จาก GitHub (ตรึง commit + sha256) แบบ `openshift/db-setup-job/3-run-from-git.yaml`
- 📄 `docs/modules/group-platform.md`
