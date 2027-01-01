-- DR ("Product DB" · eyhclzkifitbhbljgoav) — ส่งซ่อมภายนอกรอบ 2 ต้องไม่ลบเวลารอบแรก (01/01/2027)
-- เดิม vendor_sent_at/vendor_back_at มีชุดเดียว ส่งซ้ำ = เวลารอบแรกหาย แล้วไปนับเป็นเวลาซ่อมของช่าง
-- ใหม่: รอบที่กลับแล้วเก็บเป็น [{sent, back, supplier}] · รอบปัจจุบันอยู่ 2 คอลัมน์เดิม · ใบเก่า = []
-- ย้อน: ย้อนโค้ดก่อน แล้วค่อย drop column
alter table public.mtn_orders add column if not exists vendor_trips jsonb not null default '[]'::jsonb;
notify pgrst, 'reload schema';
