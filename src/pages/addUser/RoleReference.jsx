/* 📚 ตารางอ้างอิงชุดสิทธิ์ของหน้า /add-user — ย้ายจาก AddUser.jsx (2026-12-10 · เรียกเป็นฟังก์ชันตรงตำแหน่งเดิม โครง React ไม่เปลี่ยน) */
import { tr } from '../../utils/i18n';
import { ROLE_OPTIONS, ORG_LEVELS } from '../../utils/roleMeta';
import { accessSummaryForRole } from '../../App';
import CollapseCard from '../../components/CollapseCard';   // 📚 ตารางอ้างอิงชุดสิทธิ์ — พับเป็นค่าเริ่มต้น (21/10 · คำสั่ง user)
import Icon from '../../components/Icon';
import { ROLE_GROUPS } from './shared';

export function renderRoleReference() {
  return (
    <CollapseCard id="role_ref" storePrefix="add_user" defaultOpen={false}
        title={tr('ชุดสิทธิ์มีอะไรบ้าง / เข้าหน้าไหนได้')} count={ROLE_OPTIONS.length}
        style={{ background: 'var(--bg3)', border: '1px solid var(--border2)' }}>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 8 }}>
          {tr("หมวดที่เข้าได้อ่านสดจากตารางสิทธิ์ปัจจุบัน — ปรับรายหน้าได้ที่เมนู จัดการสิทธิ์")}
        </div>
        {/* 🏷️ ผูกชุดสิทธิ์แกน "ขอบเขต" เข้ากับระดับในรหัส Cost Center (21/10 · คำสั่ง user)
            🔴 เป็นวิธี "อ่านรหัส" ให้คนเข้าใจตรงกัน — ระบบยังตัดสินลำดับชั้นจากผังองค์กรจริงเสมอ */}
        <div style={{ fontSize: 11, lineHeight: 1.7, color: 'var(--muted)', marginBottom: 10,
          padding: '7px 10px', borderRadius: 'var(--r-md)', background: 'var(--card-surf)', border: '1px solid var(--border2)' }}>
          <b style={{ color: 'var(--text2)' }}>{tr('อ่านรหัส Cost Center ยังไง')}</b> {tr('— ตัวอย่าง')} <code>2140462100</code> ·
          {' '}<code>21</code> {tr('กลุ่มธุรกิจ ·')} <code>40</code> {tr('โรงงานเรา (')}<code>2140</code> = {tr("ทั้งโรงงาน")}) ·
          {' '}<b style={{ color: 'var(--text2)' }}>{tr("หลักที่ 5 = ระดับในผัง")}</b> (3 {tr("ฝ่าย · 4 ส่วนงาน · 5 แผนก · 6 กลุ่ม/ไลน์")}) ·
          {' '}{tr("หลักที่ 6 = หน่วยไหนในระดับนั้น (46 / 47 …) · ที่เหลือ = แตกย่อยลงไป")}
          <div style={{ marginTop: 3 }}>
            <Icon glyph="🏢" size="1em" /> <b style={{ color: 'var(--text2)' }}>{tr("ยังไม่มีชุดสิทธิ์ของชั้น \"แผนก\" (เลเวล 5) แยกต่างหาก")}</b> —
            {tr("ใช้")} <b>{tr('สิทธิ์ระดับส่วน')}</b> {tr('แล้วติ๊ก')} <b>{tr('Cost Center ของแผนกนั้น')}</b> ({tr("ช่อง ④ ในหน้าแก้บัญชี) ⇒ แก้ได้เฉพาะแผนกนั้น + ทุกไลน์/ทีมใต้ลงไป")}
          </div>
          <div style={{ marginTop: 3 }}>
            🔴 {tr("ป้าย \"เลเวล\" เป็นแค่วิธีอ่าน")} — <b>{tr('ระบบตัดสินลำดับชั้นจากผังองค์กรจริง (/org-setup) ไม่ใช่จากตัวเลขรหัส')}</b>
          </div>
        </div>
        {/* ⚠️ ย้ำให้ชัดว่า role ≠ ตำแหน่งงาน — เคยเข้าใจผิดว่า "ส่วนวิศวกรรม" คือตำแหน่งวิศวกร */}
        <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 10, lineHeight: 1.5 }}>
          {tr("ชุดสิทธิ์")} <b>{tr('ไม่ใช่ตำแหน่งงาน')}</b> {tr('— ตำแหน่งจริง (วิศวกร / ช่างเทคนิค / หัวหน้าแผนก) กรอกที่ช่อง “ตำแหน่งงาน” แยกต่างหาก')}<br />
          {tr("เช่น")} <b>{tr('วิศวกรที่สังกัดแผนกซ่อมบำรุง')}</b> {tr('ให้เลือกชุดสิทธิ์')} <b>{tr('ซ่อมบำรุง')}</b> {tr("แล้วกรอกตำแหน่งว่า “วิศวกร” — ไม่ใช่เลือก “ส่วนวิศวกรรม")}”
        </div>
        {ROLE_GROUPS.map(g => (
          <div key={g.axis} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text)', marginBottom: 2 }}>
              {tr(g.label)} <span style={{ fontWeight: 400, color: 'var(--muted)' }}>— {tr(g.hint)}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', gap: 8 }}>
              {g.roles.map(r => {
                const sum = accessSummaryForRole(r.value);
                return (
                  <div key={r.value} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: r.color, flexShrink: 0, marginTop: 5 }} />
                    <div style={{ minWidth: 0 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: r.color }}>{tr(r.label)}</span>
                      {/* 🏷️ ระดับองค์กรที่ role นี้เทียบได้ = หลักที่ 5 ของรหัส Cost Center (ป้ายอ่านอย่างเดียว) */}
                      {r.orgLevel && (
                        <span title={`${tr("เทียบกับรหัส Cost Center: หลักที่")} 5 = ${r.orgLevel} (${ORG_LEVELS[r.orgLevel]}) · ${tr("ระบบตัดสินลำดับชั้นจากผังองค์กรจริง ไม่ใช่จากตัวเลข")}`}
                          style={{ fontSize: 11, fontWeight: 700, marginLeft: 6, padding: '0 5px', borderRadius: 'var(--r-xs)',
                            background: 'var(--blue-dim)', color: 'var(--blue)', border: '1px solid var(--blue-line)' }}>
                          {tr("เลเวล")} {r.orgLevel} · {ORG_LEVELS[r.orgLevel]}
                        </span>
                      )}
                      <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 6 }}>{tr(r.desc)}</span>
                      <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>
                        {sum.all ? tr("✅ เข้าได้ทุกหน้า") : sum.total === 0 ? tr("— ยังไม่เปิดสิทธิ์หน้าไหน") : `${tr("เข้าได้")} ${sum.total} ${tr("หน้า")}: ${sum.groups.join(' · ')}`}
                      </div>
                      {/* 13/11: role ไม่มีใบผ่านข้ามหน่วยอีกแล้ว — "แก้ของหน่วยไหนได้" ตั้งรายคนที่ช่อง ④/🌐 ของแต่ละบัญชี */}
                      <div style={{ fontSize: 11, marginTop: 1, color: 'var(--muted)' }}>
                        <Icon glyph="🔒" size="1em" /> role = {tr("ชุดปุ่ม · แก้ได้เฉพาะหน่วยที่บัญชีนั้นดูแล (ตั้งรายคนที่ช่องขอบเขต / ใบผ่าน")} <Icon glyph="🌐" size="1em" />)
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </CollapseCard>
  );
}
