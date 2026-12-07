-- 📡→🌡️ ผูก MQTT topic กับ "ชนิดเซนเซอร์" (vibration / temp ฯลฯ) ได้จากหน้า topic เดิม
-- Project: DR ("Product DB" · eyhclzkifitbhbljgoav) · 2026-12-07 · คำสั่ง user "เอาทาง ข. ทำให้เลือกได้ในหน้า topic"
-- ที่มา: ทีมส่งค่าเซนเซอร์ supplier เป็น topic ละค่า (`hdf/<อุปกรณ์>/vib_overall`) แต่ช่อง "ค่าที่อ่าน" มีแค่ค่าไฟ 6 ตัว
-- 📄 docs/modules/integration-hub.md §ผูก topic → ชนิดเซนเซอร์
--
-- แถว field = 'sensor' → ingest-energy เขียนลง sensor_readings (ไม่เข้า energy_live / energy_readings)
--   · ชนิด = sensor_kind (ต้องเป็นชนิดที่เพิ่มเองใน integration_kinds) · จุดวัด = sensor_point (ข้อความ)
--   · ไม่ผูกกับไลน์/โซนค่าไฟ ⇒ scope_kind/scope_name ว่างได้เฉพาะแถวเซนเซอร์
-- additive: แถวเดิมทุกแถว (ค่าไฟ) ผ่าน check ใหม่เหมือนเดิม · โค้ดเดิมที่อ่านตารางนี้ข้ามแถว scope ว่างอยู่แล้ว
-- ย้อน (หลัง revert โค้ด + ลบแถว field='sensor'):
--   delete from public.energy_meter_topics where field = 'sensor';
--   alter table public.energy_meter_topics drop constraint energy_meter_topics_sensor_shape;
--   alter table public.energy_meter_topics drop constraint energy_meter_topics_field_check;
--   alter table public.energy_meter_topics add constraint energy_meter_topics_field_check check (field in ('kw','kwh_total','kvar','pf','v','a'));
--   alter table public.energy_meter_topics alter column scope_kind set not null, alter column scope_name set not null;
--   alter table public.energy_meter_topics drop column sensor_kind, drop column sensor_point;

alter table public.energy_meter_topics
  add column if not exists sensor_kind  text references public.integration_kinds(key) on update cascade,
  add column if not exists sensor_point text;

alter table public.energy_meter_topics alter column scope_kind drop not null;
alter table public.energy_meter_topics alter column scope_name drop not null;

alter table public.energy_meter_topics drop constraint if exists energy_meter_topics_field_check;
alter table public.energy_meter_topics add constraint energy_meter_topics_field_check
  check (field in ('kw','kwh_total','kvar','pf','v','a','sensor'));

-- แถวเซนเซอร์ต้องมีชนิด + จุดวัด · แถวค่าไฟต้องมีไลน์/โซนเหมือนเดิม (ห้ามปนกัน)
alter table public.energy_meter_topics drop constraint if exists energy_meter_topics_sensor_shape;
alter table public.energy_meter_topics add constraint energy_meter_topics_sensor_shape check (
  case when field = 'sensor'
    then sensor_kind is not null and length(trim(coalesce(sensor_point, ''))) > 0
    else sensor_kind is null and scope_kind is not null and length(trim(coalesce(scope_name, ''))) > 0
  end);
