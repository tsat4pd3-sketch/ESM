import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { mergeParams } from './useTabParam';
import {
  LOOKBACK_DAYS, TIME_SCALES, ALL_FROM, capBucket, normalizeRange, presetRange, isDateStr,
  periodRange, matchPeriod, periodOf, autoBucket,
} from './timeRange';
import { getWorkDate } from './workDate';

/* ══ useTimeRange — ผูก "สเกล + กรอบเวลา" ของหน้ากับ URL (2026-09-23) ════════════════
 *
 * มาตรฐานเดียวกับ `useTabParam`: สิ่งที่ผู้ใช้เห็นว่า "ตัวเองกำลังดูอะไรอยู่" ต้องอยู่ใน URL
 *   ⇒ แชร์ลิงก์พร้อมตัวกรองได้ · refresh แล้วอยู่ที่เดิม · **เจาะจากบอร์ดแล้วพากรอบเวลาไปด้วย**
 *   (22/09 user ทัก: *"เรากรอง PD3 ไว้ พอกดเข้าไปดู มันรีเฟรชไปหน้าใหม่ ต้องกรองอีกรอบ"*)
 *
 * param ที่ใช้: `?scale=` `?from=` `?to=`  — ค่า default ไม่ถูกเขียนลง URL (ลิงก์สะอาด)
 *   ⚠️ `scale` = **ขนาดแท่งในกราฟ** (hour/day/week/month/year) ไม่ใช่ "ช่วงที่ดู"
 *      ช่วงที่ดูคือ from–to เสมอ · ปุ่ม "วันนี้/สัปดาห์นี้/…" เป็นแค่ตัวเติม from–to + ขนาดแท่ง
 *      พร้อมกันผ่าน `setView({from,to,scale})` (ดูบันไดใน `timeRange.js`)
 *
 * 🔴 **ห้ามเรียก `setSearchParams({...})` ตรงๆ** — ใช้ `mergeParams` เพื่อไม่ล้าง `?tab=`/`?dept=`
 *    ของหน้าแม่ทิ้ง (บั๊กจริงที่เคยเกิดกับ PmHub — ดูหัวไฟล์ `useTabParam.js`)
 *
 * ⚠️ `today` = **วันทำงาน** ผ่าน `getWorkDate()` (ก่อน 08:00 นับเป็นเมื่อวาน) ไม่ใช่วันปฏิทิน
 *    ⇒ กะดึกที่ยังไม่จบ กด "ย้อนหลัง 30 วัน" ตอนตี 3 ต้องได้ช่วงที่จบที่ "วันทำงานของกะตัวเอง"
 */
export default function useTimeRange(opts = {}) {
  const {
    /* 🗓️ 09/12 (คำสั่ง user): **ค่าตั้งต้นทุกหน้า = เดือนนี้** — เลิกให้แต่ละหน้าตั้ง 7/30/90/120 วันเอง
       (แท็บในหน้าเดียวกันใช้ ?from=&to= ร่วมกัน แต่ค่าตั้งต้นต่างกัน ⇒ สลับแท็บแล้วช่วงเปลี่ยนเอง)
       ขนาดแท่งตั้งต้น = ตามบันไดของช่วง (เดือน → รายวัน) ไม่ใช่ค่าที่หน้าตั้งเอง */
    /* เพดานความละเอียดของ "ข้อมูลหน้านี้" — ดูเหตุผลรายตาราง ใน `timeRange.js`
       ใช้ล้าง `?scale=` ที่แก้มือมาละเอียดเกินจริงด้วย (เช่น `?scale=hour` บนจอ OEE
       ซึ่ง `bucketKey` จะคืน null ⇒ ทุกแถวตกถังเดียวชื่อ "null" = กราฟแท่งเดียวที่ดูเหมือนจริง) */
    finest = 'hour', coarsest = 'year',
    /* "ทั้งหมด" เริ่มวันไหน — หน้าที่มีข้อมูลเก่ากว่าระบบ (ทะเบียนพนักงาน/ลาออก) ส่งเอง */
    allFrom = ALL_FROM,
    param = { scale: 'scale', from: 'from', to: 'to' },
  } = opts;

  const [sp, setSp] = useSearchParams();
  const today = opts.today || getWorkDate();

  /* `?last=N` = "ย้อนหลัง N วันนับจากวันนี้" แบบเลื่อนตามวัน (20/10) — จอวนหน้า (/display-rotation)
     ตั้ง from/to ตายตัวไม่ได้ (พรุ่งนี้ก็ล้าสมัย) ⇒ ใช้แทนช่วงตั้งต้นของหน้า · มี from/to ใน URL = from/to ชนะ */
  const rawLast = Number(sp.get('last'));
  const last = Number.isInteger(rawLast) && rawLast >= 1 && rawLast <= 3660 ? rawLast : null;
  const def = useMemo(() => (last ? presetRange(last, today) : periodRange('month', today))
    || { from: today, to: today }, [last, today]);

  /** ขนาดแท่งตามบันไดของช่วง — ค่านี้ไม่เขียนลง URL (ลิงก์สะอาด) */
  const autoScaleOf = useCallback((f, t) => capBucket(
    periodOf(matchPeriod(f, t, today, { allFrom }))?.bucket || autoBucket(f, t), finest, coarsest),
  [today, allFrom, finest, coarsest]);

  const rawFrom = sp.get(param.from);
  const rawTo = sp.get(param.to);
  /* ค่าที่อ่านไม่ออกใน URL → ตกกลับค่าตั้งต้น **ห้ามปล่อยเป็น null แล้วให้จอขึ้น "ไม่มีข้อมูล"**
     (URL แก้มือได้เสมอ · คนก๊อปลิงก์ตกหล่นเป็นเรื่องปกติ) */
  const range = normalizeRange(isDateStr(rawFrom) ? rawFrom : def.from,
    isDateStr(rawTo) ? rawTo : def.to);

  const rawScale = sp.get(param.scale);
  const scale = TIME_SCALES.some(s => s.key === rawScale)
    ? capBucket(rawScale, finest, coarsest)
    : autoScaleOf(range.from, range.to);

  const set = useCallback((patch, o) => {
    setSp(prev => {
      const cur = new URLSearchParams(prev);
      const next = { ...patch };
      const curFrom = isDateStr(cur.get(param.from)) ? cur.get(param.from) : def.from;
      const curTo = isDateStr(cur.get(param.to)) ? cur.get(param.to) : def.to;
      if (next.from !== undefined || next.to !== undefined) {
        const n = normalizeRange(
          next.from !== undefined ? next.from : curFrom,
          next.to !== undefined ? next.to : curTo);
        next.from = n.from; next.to = n.to;
      }
      const out = {};
      if (next.scale !== undefined) {
        const f = next.from ?? curFrom, t = next.to ?? curTo;
        out[param.scale] = next.scale === autoScaleOf(f, t) ? null : next.scale;
      }
      /* มี `?last=` อยู่ = ค่าตั้งต้นเป็นของ last ⇒ เขียน from/to ลง URL ตรงๆ (ห้ามละเพราะเท่าค่าตั้งต้น) */
      const viaLast = !!cur.get('last');
      if (next.from !== undefined) out[param.from] = !viaLast && next.from === def.from ? null : next.from;
      if (next.to !== undefined) out[param.to] = !viaLast && next.to === def.to ? null : next.to;
      return mergeParams(cur, out);
    }, { replace: !!o?.replace });
  }, [setSp, param.scale, param.from, param.to, def.from, def.to, autoScaleOf]);

  return {
    scale, from: range.from, to: range.to, today, allFrom,
    setScale: (s) => set({ scale: s }),
    setFrom: (v) => set({ from: v }),
    setTo: (v) => set({ to: v }),
    setRange: (from, to) => set({ from, to }),
    setPreset: (days) => { const r = presetRange(days, today); if (r) set({ from: r.from, to: r.to }); },
    /* เปลี่ยน "ช่วง + ขนาดแท่ง" พร้อมกันใน **ครั้งเดียว** — กดปุ่มช่วงทีเขียน URL 2 รอบ
       = ประวัติ 2 ชั้น ⇒ กด Back ครั้งเดียวไม่กลับ (บั๊กที่ผู้ใช้เจอเป็น "ปุ่ม Back เสีย") */
    setView: (patch) => set(patch),
    presets: LOOKBACK_DAYS,
  };
}
