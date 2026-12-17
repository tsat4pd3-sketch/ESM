/* 🏛️ ตัวแกะบัตรผู้ดูแลกรุ๊ป (ขั้น E1) — ฟังก์ชันล้วน ไม่ import อะไร (เทสใน node ได้) · hook อยู่ utils/grpAdmin.js */
export const GRP_ADMIN_NONE = Object.freeze({ su: false, adm: Object.freeze([]), central: false });

/** แกะช่องผู้ดูแลจาก access token (JWT) · แกะไม่ได้/ไม่มีช่อง = NONE (ไม่ใช่ผู้ดูแล) */
export function grpAdminFromJwt(token) {
  try {
    const seg = String(token || '').split('.')[1];
    if (!seg) return GRP_ADMIN_NONE;
    const b64 = seg.replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));   // เบราว์เซอร์ + node ≥16 มี atob
    const g = JSON.parse(json)?.grp;
    if (!g || typeof g !== 'object' || !('su' in g)) return GRP_ADMIN_NONE;
    return {
      su: g.su === true,
      adm: Array.isArray(g.adm) ? g.adm.filter(x => typeof x === 'string') : [],
      central: g.central === true,
    };
  } catch {
    return GRP_ADMIN_NONE;
  }
}

/** เป็นผู้ดูแลอะไรสักอย่างไหม (โชว์ลิงก์ศูนย์ผู้ดูแล) */
export const isGrpAdmin = (g) => !!g && (g.su === true || (Array.isArray(g.adm) && g.adm.length > 0));
