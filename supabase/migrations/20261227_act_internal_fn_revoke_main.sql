-- 🔒 MAIN — ปิดฟังก์ชันภายในไม่ให้จอเรียกตรง (27/12 · ตามหลัง 20261226c/d)
--    Supabase แจกสิทธิ์ execute ให้ authenticated ตั้งแต่สร้างฟังก์ชัน ⇒ `revoke … from public, anon` อย่างเดียวไม่พอ
--    act_task_set ไม่เช็คสิทธิ์เอง (act_task_report เช็คให้ก่อน) — เปิดไว้ = ใครล็อกอินก็เขียน % ของแผนได้ · รันซ้ำได้
revoke execute on function public.act_task_set(text, uuid, int, date, text), public.act_can_report(text, int, text, uuid), public.act_is_task_owner(text),
  public.act_task_update_cleanup(), public.act_all_teams() from public, anon, authenticated;
-- ย้อนกลับ: grant execute on function … to authenticated (ไม่แนะนำ)
