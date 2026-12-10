-- 🤖 AskBot โหมด AI (Gemini · ต้นแบบ) — คีย์สิทธิ์ askbot:ai · Project: MAIN ("MAIN" · ewhdfqwfwofivojtsizn)
-- 2026-12-09 · คำสั่ง user "admin เท่านั้นก่อน" ⇒ ลงแค่ทะเบียน (ให้โผล่ในจอ /permissions) · ไม่ seed role_permissions
--   ⇒ canSeeded('askbot','ai') = admin เท่านั้น · has_perm('askbot:ai') ใน Edge Function askbot-ai = admin เท่านั้น
-- rollback: delete from permission_catalog where resource = 'askbot' and action = 'ai';
insert into permission_catalog (resource, action, label, group_name, sort)
values ('askbot', 'ai', 'แชทถามข้อมูล — โหมด AI (Gemini · ส่งข้อความคำถามไป Google · ต้นแบบ)', 'ภาพรวม', 142)
on conflict (resource, action) do nothing;
