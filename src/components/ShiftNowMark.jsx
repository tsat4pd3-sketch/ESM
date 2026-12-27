/* ▶ ไฮไลต์ "กะที่กำลังเดินอยู่" บนไทม์ไลน์ Heijunka (22/12 · คำสั่ง user ผ่านคุยโทร 16–21/12)
 *
 * บอร์ดวาดทุกไลน์เป็น 2 แถบ (☀️ 08:00–20:00 · 🌙 20:00–08:00) ⇒ หน้างานถามว่า "ตอนนี้คือกะไหน"
 * กติกา (ภาพจำลองที่ user เคาะ "ไฮไลต์แบบนี้ใช้ได้"):
 *   · แถบของกะที่ `nowMs` ตกอยู่ = พื้นฟ้าจาง + แถบฟ้าชิดซ้าย + ป้าย "▶ กะปัจจุบัน" ขวาสุดของแถบ
 *   · แถบอื่น = เหมือนเดิม · ดูวันย้อนหลัง/ล่วงหน้า (`nowMs` ไม่อยู่ในกรอบ) = ไม่มีไฮไลต์เลย
 * 🔴 ใช้ร่วม /dashboard + /management — **ห้ามวาดไฮไลต์กะเองในหน้า**
 */
import React from 'react';
import Icon from './Icon';
import { tr } from '../utils/i18n';

const HALF_MS = 12 * 3600000;

/** แถบกะนี้คือกะที่กำลังเดินอยู่ไหม */
export const isCurrentHalf = (half, nowMs) =>
  !!half && Number.isFinite(nowMs) && nowMs >= half.startMs && nowMs < half.startMs + HALF_MS;

/** style ที่ต่อท้าย style เดิมของแถบกะ (ไม่ใช่กะปัจจุบัน = ไม่เปลี่ยนอะไร) */
export const shiftRowNowStyle = (active) => (active
  ? { background: 'var(--blue-dim)', boxShadow: 'inset 3px 0 0 var(--blue)' }
  : null);

/** ไอคอนกะมุมซ้ายล่างของแถบ (เหมือนเดิม) — กะปัจจุบันได้ป้าย "▶ กะปัจจุบัน" ขวาสุดเพิ่ม */
export function ShiftHalfTag({ half, active, fontSize = 11 }) {
  const glyph = half?.key === 'am' ? '☀️' : '🌙';
  const icon = (
    <span style={{ position: 'absolute', left: 3, bottom: 1, fontSize, opacity: 0.55, zIndex: 2, pointerEvents: 'none' }}>
      <Icon glyph={glyph} size="1em" />
    </span>
  );
  if (!active) return icon;
  /* ป้ายอยู่ขวาสุดของแถบ — ซ้ายล่างคือจุดที่ใบแรกของกะเขียนเลขชิ้นอยู่ (วางทับแล้วอ่านใบไม่ได้) */
  return (
    <>
      {icon}
      <span style={{
        position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', zIndex: 3, pointerEvents: 'none',
        display: 'inline-flex', alignItems: 'center', gap: 3, fontSize, fontWeight: 800, lineHeight: 1.2,
        color: 'var(--blue)', background: 'var(--card)', border: '1px solid var(--blue-line)',
        borderRadius: 'var(--r-xs)', padding: '0 4px', whiteSpace: 'nowrap',
      }}>
        ▶ {tr('กะปัจจุบัน')}
      </span>
    </>
  );
}
