/* ══ 🏛️ ผู้ดูแลระบบกรุ๊ป (ขั้น E1) — อ่าน "บัตร" ใน JWT ว่าเป็น super user / admin ไซต์ไหน (12/12) ══════════════
   ใช้เฉพาะ build ของ INET (`IS_GROUP`) — ระบบเดิม (Render + Supabase) ไม่มีช่องพวกนี้ในบัตร ⇒ ได้ NONE เสมอ
   🔴 **ใช้ซ่อน/โชว์อย่างเดียว ไม่ใช่ด่าน** — ตัวตัดสินจริงอยู่ฐาน (RPC `grp_*` เช็คทะเบียนสด · `grp.can_admin()`)
   · บัตรอายุ ~1 ชม. ⇒ เพิ่งได้รับมอบ/ถูกถอด เมนูจะตามเมื่อบัตรต่ออายุหรือ login ใหม่
   · บัตรกลาง: `grp { su, adm:[ไซต์], central }` (inet/migrations/group/20261212b) · 📄 docs/GROUP-ADMIN-DESIGN.md §1 */
import { useEffect, useState } from 'react';
import { IS_GROUP } from '../appPlatform';
import { supabase } from '../supabaseClient';
import { GRP_ADMIN_NONE, grpAdminFromJwt, isGrpAdmin } from './grpAdminClaims.js';

export { GRP_ADMIN_NONE, grpAdminFromJwt, isGrpAdmin };

const sameAdmin = (a, b) => a.su === b.su && a.central === b.central && a.adm.join() === b.adm.join();

/** hook: ช่องผู้ดูแลของบัตรปัจจุบัน · ตามบัตรที่ต่ออายุ · ระบบเดิม = NONE คงที่ (ไม่แตะ auth เลย) */
export function useGrpAdmin() {
  const [g, setG] = useState(GRP_ADMIN_NONE);
  useEffect(() => {
    if (!IS_GROUP) return undefined;
    let alive = true;
    const apply = (token) => {
      if (!alive) return;
      const next = grpAdminFromJwt(token);
      setG(prev => (sameAdmin(prev, next) ? prev : next));
    };
    supabase.auth.getSession().then((res) => apply(res?.data?.session?.access_token));
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, session) => apply(session?.access_token));
    return () => { alive = false; sub?.subscription?.unsubscribe(); };
  }, []);
  return g;
}
