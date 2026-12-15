-- 🤖 ผู้ช่วย AI ฟรี (Gemini · ต้นแบบ) — คีย์สิทธิ์ ai:assist · Project: MAIN ("MAIN" · ewhdfqwfwofivojtsizn)
-- 2026-12-15 · คำสั่ง user "1+2+3+6 ลุยเลย" · แบบเดียวกับ askbot:ai (20261209c) — ลงแค่ทะเบียน ไม่ seed role_permissions
--   ⇒ canSeeded('ai','assist') = admin เท่านั้น · has_perm('ai:assist') ใน Edge Function ai-assist = admin เท่านั้น
--   ⇒ เปิดให้ role อื่นทีหลังที่ /permissions (ไม่ต้อง deploy)
-- หน้า /ai-assist: คีย์หน้า (page:*) ไม่อยู่ใน permission_catalog ตามแบบเดิม · ไม่ seed = admin เท่านั้น
-- เพิ่มแถวอย่างเดียว · idempotent · ไม่แตะ RLS
insert into permission_catalog (resource, action, label, group_name, sort)
values ('ai', 'assist', 'ผู้ช่วย AI — เดาหมวด/ร่าง 8D·Why-Why/แปล/ชี้ป้ายซ้ำ (Gemini ฟรี · ส่งข้อความที่ระบุไป Google · ต้นแบบ)', 'ภาพรวม', 143)
on conflict (resource, action) do nothing;

-- ── ตรวจหลังรัน (MAIN) — ต้องได้ 1 แถว ──
-- select resource, action, label from permission_catalog where resource = 'ai' and action = 'assist';

-- ── Rollback (MAIN) ──
-- delete from permission_catalog where resource = 'ai' and action = 'assist';
