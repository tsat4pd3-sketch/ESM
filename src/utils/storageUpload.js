/* ── storageUpload — อายุ cache ของไฟล์บน Supabase Storage จุดเดียวของทั้งแอป (2026-09-11) ──

   ทำไมต้องมี — **ต้นเหตุที่ทำให้ egress เกินโควต้าจนระบบล็อกทั้งองค์กร (11 ก.ย. 2026)**
   `supabase.storage.upload()` ถ้าไม่ส่ง `cacheControl` มา จะใช้ค่า default = **max-age=3600 (1 ชม.)**
   → เบราว์เซอร์/CDN ทิ้ง cache ทุกชั่วโมงแล้ว**โหลดรูปใหม่ทั้งชุด**
   วัดจริงวันที่ล็อก: `employee-photos` 229 รูป = 124 MB · เปิดหน้าเช็คชื่อ/Management
   ที่โชว์รูปทั้งไลน์ = จ่าย egress ซ้ำทุกชั่วโมง ทั้งที่**ไฟล์ไม่เคยเปลี่ยน**
   (ตรวจแล้ว: 25 จุดอัปโหลดทั้งระบบ **ไม่มีสักจุดเดียว**ที่ตั้ง cacheControl)

   ── หลักที่ใช้ตัดสิน (สำคัญกว่าตัวเลข) ────────────────────────────────────────
   **"URL นี้ถูกเขียนทับด้วยไฟล์ใหม่ได้ไหม"** ไม่ใช่ "รูปเปลี่ยนบ่อยไหม"
   · path มี `Date.now()`/uuid = เปลี่ยนรูป = **URL ใหม่เสมอ** → ของเก่าไม่มีใครเรียกอีก
     ⇒ cache ยาวได้เต็มที่ ไม่มีทางเห็นของเก่าค้าง (`IMMUTABLE`)
   · path คงที่ + `upsert: true` = **ทับไฟล์เดิมที่ URL เดิม** → cache ยาว = คนเห็นรูปเก่าค้างเป็นปี
     ⇒ ต้องสั้นเท่าเดิม (`MUTABLE`)

   ⚠️ **จุดอัปโหลดใหม่ทุกจุดต้องเรียก `uploadOpts()` ห้ามส่ง object ดิบเข้า `.upload()`**
      มีเทสบังคับไว้แล้ว (`__tests__/storageUpload.test.mjs`) — ลืมแล้ว `npm run build` ไม่ผ่าน
      และถ้า path ที่ใช้เป็น path คงที่ (ทับได้) **ต้องใส่ `mutable: true`** ไม่งั้นผู้ใช้จะเห็นรูปเก่า

   ⚠️ ไฟล์ที่อัปไปก่อนหน้านี้ฝัง `max-age=3600` ไว้ใน `storage.objects.metadata` แล้ว
      แก้โค้ดอย่างเดียวไม่ย้อนไปช่วยของเก่า — backfill ด้วย migration
      `20260911_storage_cache_control_backfill.sql` (Main) / `..._dr.sql` (DR)                    */

/** ไฟล์ที่ path ไม่มีวันซ้ำ (มี Date.now()/uuid) — เปลี่ยนรูป = URL ใหม่ ⇒ cache ได้ยาวสุด */
export const CACHE_IMMUTABLE = '31536000';   // 1 ปี

/** ไฟล์ที่ทับ path เดิมได้ (upsert + path คงที่) — ยาวกว่านี้ = ผู้ใช้เห็นรูปเก่าค้าง */
export const CACHE_MUTABLE = '3600';         // 1 ชม. (= ค่า default เดิมของ Supabase)

/**
 * ห่อ options ของ `storage.upload()` ให้มี cacheControl เสมอ
 *
 * @param {object}  opts              options เดิมที่จะส่งให้ `.upload()` (upsert/contentType ฯลฯ)
 * @param {boolean} opts.mutable      true = path คงที่ ทับไฟล์เดิมได้ → cache สั้น
 *                                    (ค่า default false = path มี timestamp/uuid → cache 1 ปี)
 * @returns options เดิม + cacheControl  (ระบุ cacheControl มาเองจะชนะเสมอ)
 */
export function uploadOpts(opts = {}) {
  const { mutable = false, ...rest } = opts;
  return { cacheControl: mutable ? CACHE_MUTABLE : CACHE_IMMUTABLE, ...rest };
}

/* ══ เพดานของแต่ละถัง (bucket) — สำเนาของ storage.buckets ทั้ง 2 project (23/12/2026) ══════════
   ทำไมต้องมี (ผลตรวจจุดอัปโหลด 23/12): ถังตั้ง `file_size_limit` + `allowed_mime_types` ไว้ฝั่ง server
   แต่ client ไม่รู้ ⇒ 3 อาการ
     1. ส่ง PDF เข้า `four-m-images` (รับแต่รูป) = **ถูกปฏิเสธทุกครั้ง** ผู้ใช้เห็นแค่ "อัปโหลดไม่สำเร็จ"
     2. ไฟล์ที่ `type` ว่าง (ตัวจัดการไฟล์ Android/Windows) — supabase-js **ทิ้ง option `contentType`
        เมื่อส่ง Blob/File** (ห่อเป็น FormData) ⇒ server เห็น `application/octet-stream` แล้วปฏิเสธ
        ⇒ **MIME ต้องอยู่ที่ `blob.type` เท่านั้น** — ใช้ `withMime()` ห่อก่อนอัป
     3. GIF/ไฟล์ดิบเกินเพดานถัง → ข้อความ error ภาษาอังกฤษดิบ
   ⇒ จุดอัปโหลดที่รับไฟล์ "ดิบ" (ไม่ได้บีบเป็นรูปที่รู้ชนิดแน่) ต้องเรียก `bucketReject()` ก่อน แล้ว toast ข้อความที่คืนมา
   🔴 เปลี่ยนเพดานถังใน Supabase = แก้ตารางนี้ในคอมมิทเดียวกัน · SQL เทียบอยู่ docs/modules/storage-images.md §เพดานถัง
   🔴 ถังใหม่ต้องเติมที่นี่ — ด่าน `storage-bucket-rules-complete` ตรวจว่าทุกชื่อถังในโค้ดมีแถวที่นี่
   `maxMB: null` = ไม่จำกัด · `mimes: null` = รับทุกชนิด */
export const BUCKET_RULES = {
  // ── Main ──
  'employee-photos': { maxMB: 5,  mimes: null },
  'part-images':     { maxMB: 5,  mimes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] },
  'signatures':      { maxMB: null, mimes: null },
  'four-m-images':   { maxMB: 5,  mimes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'] },
  'pm-images':       { maxMB: 5,  mimes: ['image/jpeg', 'image/png', 'image/webp'] },
  'qa-drawings':     { maxMB: null, mimes: null },
  'avatars':         { maxMB: 2,  mimes: ['image/jpeg', 'image/png', 'image/webp'] },
  'pe-images':       { maxMB: 5,  mimes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] },
  'npi-files':       { maxMB: 20, mimes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'] },
  'feedback-images': { maxMB: 5,  mimes: ['image/jpeg', 'image/png', 'image/webp'] },
  'action-images':   { maxMB: 5,  mimes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] },
  'ojt-files':       { maxMB: 20, mimes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'] },
  'mkt-files':       { maxMB: 50, mimes: null },
  'act-public':      { maxMB: 20, mimes: ['application/pdf', 'image/webp', 'image/jpeg', 'image/png'] },
  'wi-images':       { maxMB: null, mimes: null },
  'act-cfo':         { maxMB: 5,  mimes: ['image/webp', 'image/jpeg', 'image/png'] },
  'act-kyt':         { maxMB: 10, mimes: ['image/webp', 'image/jpeg', 'image/png', 'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'] },
  'act-kaizen':      { maxMB: 5,  mimes: ['image/webp', 'image/jpeg', 'image/png'] },
  'act-qcc':         { maxMB: 5,  mimes: ['image/webp', 'image/jpeg', 'image/png'] },
  'su-public':       { maxMB: 2,  mimes: ['image/webp', 'image/jpeg', 'image/png'] },
  // ── DR ──
  'product-images':     { maxMB: null, mimes: null },
  'jig-images':         { maxMB: 40, mimes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'model/gltf-binary', 'application/octet-stream'] },
  'improvement-images': { maxMB: 5,  mimes: null },
  'mtn-images':         { maxMB: 5,  mimes: null },
  'demand-mail':        { maxMB: 20, mimes: null },
  'quality-images':     { maxMB: 5,  mimes: null },
};

/** นามสกุล → MIME (ใช้เมื่อ `file.type` ว่าง/octet-stream) */
const EXT_MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp',
  glb: 'model/gltf-binary',
};
const extOfName = (n) => { const s = String(n ?? ''); const i = s.lastIndexOf('.'); return i > 0 ? s.slice(i + 1).toLowerCase() : ''; };

/** MIME ที่ server จะเห็นจริง — `type` ของไฟล์ก่อน · ว่าง/octet-stream = เดาจากนามสกุล · ไม่รู้ = '' */
export function mimeOf(file, name) {
  const t = String(file?.type || '').toLowerCase();
  if (t && t !== 'application/octet-stream') return t;
  return EXT_MIME[extOfName(name || file?.name)] || t;
}

/** ห่อไฟล์ให้ `type` ถูกต้องก่อนอัป (supabase-js ส่ง MIME จาก blob.type เท่านั้น) · ถูกอยู่แล้ว = คืนตัวเดิม */
export function withMime(file, name) {
  if (!file) return file;
  const want = mimeOf(file, name);
  if (!want || want === String(file.type || '').toLowerCase()) return file;
  const fname = name || file.name || 'file';
  try { return new File([file], fname, { type: want }); }
  catch { return new Blob([file], { type: want }); }   // เบราว์เซอร์เก่าที่สร้าง File ไม่ได้
}

const fmtMB = (b) => (b / 1048576).toFixed(b < 10485760 ? 1 : 0);

/**
 * ไฟล์นี้ถังรับไหม — คืน **ข้อความภาษาไทยบอกเหตุผล+ทางแก้** (ให้ผู้เรียก toast) · `null` = รับได้
 * ถังที่ไม่อยู่ใน BUCKET_RULES = ไม่ตัดสิน (คืน null) — ด่านในเทสบังคับให้ทุกถังมีแถวอยู่แล้ว
 */
/** นามสกุลไฟล์จาก "ชนิดจริง" ของ blob (23/12 · ผลตรวจจุดอัปโหลด)
 *  🔴 ห้าม hardcode '.jpg' — ตัวบีบ/ครอปอาจคืน webp/png (Safari เก่าเขียน webp ไม่ได้ ⇒ คืน jpeg/png เอง)
 *  ชื่อไฟล์ไม่ตรงเนื้อ = path หลอก + ระบบที่เดาชนิดจากนามสกุลเปิดผิด · ไม่รู้ชนิด = `fallback` */
export function extOfBlob(blob, fallback = 'jpg') {
  const t = String(blob?.type || '').toLowerCase();
  if (t === 'image/jpeg' || t === 'image/jpg') return 'jpg';
  const hit = Object.keys(EXT_MIME).find(k => EXT_MIME[k] === t);
  return hit || fallback;
}

export function bucketReject(bucket, file, name) {
  const rule = BUCKET_RULES[bucket];
  if (!rule || !file) return null;
  if (rule.maxMB != null && file.size > rule.maxMB * 1048576) {
    return `ไฟล์ใหญ่ ${fmtMB(file.size)} MB เกินเพดาน ${rule.maxMB} MB ของช่องนี้ — ย่อ/บีบไฟล์ก่อนแล้วลองใหม่`;
  }
  if (rule.mimes) {
    const m = mimeOf(file, name);
    if (!rule.mimes.includes(m)) {
      const ext = extOfName(name || file.name) || m || 'ไม่ทราบชนิด';
      const ok = [...new Set(rule.mimes.map(x => Object.keys(EXT_MIME).find(k => EXT_MIME[k] === x) || x.split('/')[1]))].join(' / ');
      return `ไฟล์ชนิด ${ext} ใช้กับช่องนี้ไม่ได้ — รับเฉพาะ ${ok}`;
    }
  }
  return null;
}

export default uploadOpts;
