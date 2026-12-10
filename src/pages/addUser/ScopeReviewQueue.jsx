/* 📋 คิวทบทวนสิทธิ์ของหน้า /add-user — ย้ายจาก AddUser.jsx (2026-12-10 · เรียกเป็นฟังก์ชันตรงตำแหน่งเดิม โครง React ไม่เปลี่ยน) */
import { needsScopeReview } from '../../utils/scopeDepth';
import { scopeIneffective, scopeTooWide } from '../../utils/sectionScope';
import { tr } from '../../utils/i18n';

export function renderScopeReview({ users, openWl }) {
        const review = users.filter(needsScopeReview);
        /* 🚩 "ตั้งแคบไว้แต่ไม่มีผลจริง" — แคบกว่า all แต่ไม่มีหน่วยให้ยึด ⇒ ยังเห็นทั้งโรงงาน
           ต้องแยกจากคิวข้างบน เพราะคนละอาการ: อันนั้น "ไม่เคยตั้ง" · อันนี้ "ตั้งแล้วแต่ไม่ครบ"
           ปล่อยเงียบ = จอบอกว่าถูกจำกัด แต่ความจริงไม่ถูกจำกัด (แย่กว่าไม่ตั้งเลย) */
        const ghost = users.filter(scopeIneffective);
        /* 🔓 "หัวหน้าหน้างานที่ตั้งไว้ให้เห็นทั้งโรงงาน" — คนละอาการกับ 2 กองบน:
           อันนี้ "ตั้งกว้างไว้จริงๆ" (scope_depth=all) ทั้งที่เป็น leader/supervisor หน้างาน
           `scopedLines()` บีบ leader กลับเป็นไลน์ตัวเองให้แล้ว แต่การตั้งค่ายังผิด ⇒ ต้องให้คนมาแก้ */
        const toowide = users.filter(scopeTooWide);
        if (!review.length && !ghost.length && !toowide.length) return null;
        if (openWl !== 'ghost' && openWl !== 'review' && openWl !== 'toowide') return null;
        return (<>
          {toowide.length > 0 && openWl === 'toowide' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
              background: 'var(--red-dim)', border: '1px solid var(--red-line)',
              borderRadius: 'var(--r-md)', padding: '9px 12px', marginBottom: 10, fontSize: 12, color: 'var(--text2)' }}>
              <b style={{ color: 'var(--red)' }}>{tr('หัวหน้าหน้างานตั้งไว้ให้เห็นทั้งโรงงาน')} {toowide.length} {tr('บัญชี')}</b>
              <span>
                role <b>{tr('หัวหน้ากลุ่ม/หัวหน้างาน')}</b> {tr('แต่ตั้งความกว้างเป็น')} <b>{tr('“ทั้งโรงงาน”')}</b> —
                {tr("ควรจำกัดที่หน่วยของตัวเอง · เปิดแก้ไขแล้วเลือกขอบเขตให้ตรงงานจริง")}
              </span>
              <span style={{ color: 'var(--muted)' }}>
                ({toowide.slice(0, 4).map(u => u.full_name || '—').join(' · ')}
                {toowide.length > 4 ? ` · +${toowide.length - 4}` : ''})
              </span>
            </div>
          )}
          {ghost.length > 0 && openWl === 'ghost' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
              background: 'var(--red-dim)', border: '1px solid var(--red-line)',
              borderRadius: 'var(--r-md)', padding: '9px 12px', marginBottom: 10, fontSize: 12, color: 'var(--text2)' }}>
              <b style={{ color: 'var(--red)' }}>{tr('ตั้งขอบเขตไว้แต่ไม่มีผลจริง')} {ghost.length} {tr('บัญชี')}</b>
              <span>
                {tr("เลือกความกว้างไว้แคบกว่า “ทั้งโรงงาน” แต่")}<b>{tr('ยังไม่ได้ติ๊กส่วนงาน')}</b> —
                {tr("จำกัดให้อยู่ในหน่วยตัวเองไม่ได้ถ้าไม่เคยบอกว่าหน่วยไหน")} ⇒ <b>{tr('ยังเห็นทั้งโรงงานอยู่')}</b>
              </span>
              <span style={{ color: 'var(--muted)' }}>
                ({ghost.slice(0, 4).map(u => u.full_name || '—').join(' · ')}
                {ghost.length > 4 ? ` · +${ghost.length - 4}` : ''})
              </span>
            </div>
          )}
          {review.length > 0 && openWl === 'review' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
            background: 'var(--amber-dim)', border: '1px solid var(--amber-line)',
            borderRadius: 'var(--r-md)', padding: '9px 12px', marginBottom: 10, fontSize: 12, color: 'var(--text2)' }}>
            <b style={{ color: 'var(--amber)' }}>{tr('ยังไม่ได้ทบทวนขอบเขต')} {review.length} {tr('บัญชี')}</b>
            <span>
              {tr("เห็น")}<b>{tr('ทั้งโรงงาน')}</b>{tr("เพราะไม่เคยตั้งขอบเขตไว้ — ไม่ใช่เพราะมีคนตั้งใจให้ · เปิดแก้ไขแล้วเลือก “ขอบเขตการมองเห็น” ให้ตรงงานจริง แล้วรายการนี้จะหายไปเอง")}
            </span>
            <span style={{ color: 'var(--muted)' }}>
              ({review.slice(0, 4).map(u => u.full_name || u.email || '—').join(' · ')}
              {review.length > 4 ? ` · +${review.length - 4}` : ''})
            </span>
          </div>
          )}
        </>);
      }
