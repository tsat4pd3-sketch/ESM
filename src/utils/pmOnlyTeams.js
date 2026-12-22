/* 🔧 ทีม "PM อย่างเดียว" — ทีมช่างที่มีแผน PM แต่ไม่รับใบแจ้งซ่อม (MO) (2026-12-22 · คำสั่ง user)
 *
 * ที่มา: ช่างเทคนิคประจำไลน์ของฝ่ายผลิตทำ PM ตามรอบเวลา แต่ในระบบมีแค่ทีม production (AM)
 *   ⇒ เพิ่มทีม `pd_tech` (PD TECH (PM)) ที่ `mtn_teams` · ใบแจ้งซ่อมยังส่งถึงทีม production เดิม
 *   · ช่างอยู่ทั้ง 2 ทีม (ติ๊กรายคนที่ /add-user)
 *
 * 🔴 "ทีมที่รับ MO" = `MTN_TEAMS` (`mtnTeams.js`) — ชุดเดียวกับปุ่มเลือกทีมปลายทาง MO ที่มีอยู่แล้ว
 *    key ที่ไม่อยู่ในชุดนี้ = ไม่ใช่ทีม MO ⇒
 *    · ฝั่ง PM (แผน/ตั้งค่า/ลงผล) นับทีมที่ติ๊กไว้เป็นทีมของคน (`pmTeamKeysForUser`)
 *    · ฝั่ง MO **ไม่นับ** (`dropNonMoKeys`) — ไม่งั้นช่างผลิตที่ติ๊ก PD TECH ถูกมองเป็นฝั่ง "ช่าง"
 *      ในใบซ่อม (`actorSideOf` 'both' → 'mtn') และจอ MO เลิกเลือกทีมให้อัตโนมัติ
 *    · 🔴 ตัดสินจาก `MTN_TEAMS` อย่างเดียว **ไม่รอทะเบียนโหลด** — จอคำนวณทีมใน useMemo ตอนเปิดหน้า
 *      ถ้าพึ่งทะเบียนจะได้ค่าก่อนโหลดเสร็จแล้วค้างอยู่อย่างนั้น
 *
 * ไฟล์นี้ pure (ห้าม import) — wrapper อยู่ `mtnTeams.js`
 */

/** key นี้เป็นทีมรับใบแจ้งซ่อมไหม */
export const isMoKey = (key, moKeys = []) => !!key && moKeys.includes(key)

/** ตัดทีมที่ไม่รับ MO ออก (ใช้ฝั่ง MO) — ลำดับเดิม */
export function dropNonMoKeys(list, keyOf = (v) => v, moKeys = []) {
  return (Array.isArray(list) ? list : []).filter(v => isMoKey(keyOf(v), moKeys))
}

/** ทีมของคนสำหรับงาน PM = ทีมเดิม (`teamsForUser`) + ทีมที่ติ๊กไว้ซึ่งไม่ใช่ทีม MO
 *  (ทีม MO ถูกนับใน baseTeams แล้ว · ค่าแปลกปลอมไม่ให้สิทธิ์อะไร เพราะ `canWriteTeam` เทียบตรงตัว) */
export function pmTeamKeysForUser(explicitKeys, baseTeams, moKeys = []) {
  const out = [...(Array.isArray(baseTeams) ? baseTeams : [])]
  for (const k of Array.isArray(explicitKeys) ? explicitKeys : []) {
    if (k && !isMoKey(k, moKeys) && !out.includes(k)) out.push(k)
  }
  return out
}
