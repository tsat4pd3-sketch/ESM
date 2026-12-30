/* ตารางผู้ใช้ของหน้า /add-user — ย้ายจาก AddUser.jsx (2026-12-10 · เรียกเป็นฟังก์ชันตรงตำแหน่งเดิม โครง React ไม่เปลี่ยน) */
import { issueDef, SEV_FIX } from '../../utils/userIssues';
import { tr, dateLocale } from '../../utils/i18n';
import { positionLabel } from '../../utils/positions';
import { tint } from '../../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
import { roleLabel } from '../../utils/roleMeta';
import { activityOf, activityTone, ACT_UNKNOWN } from '../../utils/accountActivity';
import Icon from '../../components/Icon';
import { ROLES } from './shared';

export function renderTableIssueBanner({ issueIdx, tableIssue, setTableIssue }) {
        /* 🔎 บอกบนจอเสมอว่าตารางถูกกรองด้วยเรื่องอะไร — ไม่งั้นคนนึกว่าบัญชีอื่นหายไป
           แก้ครบแล้ว = ตารางว่าง ⇒ เขียนว่า "เคลียร์ครบ" ไม่ใช่ "ไม่พบ user" */
        const def = tableIssue === 'fix' ? null : issueDef(tableIssue);
        const left = tableIssue === 'fix' ? issueIdx.fixUsers
          : (issueIdx.groups.fix.concat(issueIdx.groups.info).find(g => g.key === tableIssue)?.count || 0);
        return (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8, padding: '8px 12px',
            borderRadius: 'var(--r-md)', border: '1px solid var(--red-line)', background: 'var(--red-dim)', fontSize: 12.5 }}>
            <b>{tr('ตารางกรองเฉพาะ:')}</b>
            <span>{def ? `${def.what}` : tr("🔴 ทุกบัญชีที่ต้องแก้")}</span>
            <span style={{ color: left ? 'var(--red)' : 'var(--green)', fontWeight: 700 }}>
              {left ? `${tr("เหลือ")} ${left} ${tr("บัญชี")}` : tr("✓ เคลียร์ครบแล้ว")}
            </span>
            {def && <span style={{ color: 'var(--muted)' }}>{tr('วิธีแก้:')} {tr(def.fix)}</span>}
            <span style={{ flex: 1 }} />
            <button type="button" onClick={() => setTableIssue(null)}
              style={{ width: 'auto', fontSize: 11.5, padding: '3px 10px', cursor: 'pointer', borderRadius: 'var(--r-md)',
                border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--text2)' }}>{tr('แสดงทุกบัญชี')}</button>
          </div>
        );
      }

export function renderUserTable({ Th, fetchingUsers, users, tableIssue, q, review, view, lines, issueIdx, ccOfUnitName, nowMs, openEdit, chainOf = null, showUpper = false, pick = null }) {
  /* 🏭 ชั้นผังแตกคอลัมน์ตามชื่อในระบบ (24/12 · คำสั่ง user) — SPG + บริษัท/โรงงาน (ชั้นเดียวกันตามกฎ 17/12 = คอลัมน์เดียว) เฉพาะตอนเห็นหลายโรงงาน
     (โรงงานเดียว = ค่าซ้ำทั้งคอลัมน์) · แผนกขึ้นเสมอ · ทีม = ทีมกะ A/B/C */
  const byBar = !!pick?.on;   // จอคอม = เลือกแถวแล้วกดแก้ไขด้านบน (UI §6.75) · มือถือ = ปุ่มท้ายแถวเดิม
  const nCols = (review ? 10 : 9) + (showUpper ? 2 : 0) - (byBar ? 1 : 0);
  return (
    <div className="card table-sticky" style={{ padding: 0, overflowX: 'auto', marginBottom: 16, maxHeight: '65vh' }}>
        <table className="tbl-line" style={{ minWidth: 1080 }}>
          <thead>
            <tr>
              <Th label={tr('ชื่อ / อีเมล')} sortKey="name" style={{ minWidth: 200 }} />
              <Th label={tr('ตำแหน่ง')} sortKey="position" style={{ textAlign: 'center', minWidth: 100 }} />
              <Th label={tr('ชุดสิทธิ์')} sortKey="role" style={{ textAlign: 'center', minWidth: 100 }} />
              {showUpper && <Th label="SPG" sortKey="spg" style={{ textAlign: 'center', minWidth: 70 }} />}
              {showUpper && <Th label={tr('บริษัท')} sortKey="plant" style={{ textAlign: 'center', minWidth: 110 }} />}
              <Th label={tr('ส่วนงาน')} sortKey="section" style={{ textAlign: 'center', minWidth: 80 }} />
              <Th label={tr('แผนก')} sortKey="department" style={{ textAlign: 'center', minWidth: 110 }} />
              <Th label={tr('ไลน์')} sortKey="line" style={{ minWidth: 120 }} />
              <Th label={tr('ทีม')} sortKey="team" style={{ textAlign: 'center', minWidth: 70 }} />
              <Th label={tr('สร้างเมื่อ')} sortKey="created_at" style={{ textAlign: 'center', minWidth: 96 }} />
              {review && <Th label={tr('เข้าใช้ล่าสุด')} sortKey="last_login" style={{ textAlign: 'center', minWidth: 104 }} />}
              {!byBar && <th style={{ textAlign: 'center', minWidth: 80 }}>{tr('แก้ไข')}</th>}
            </tr>
          </thead>
          <tbody>
            {fetchingUsers ? (
              <tr><td colSpan={nCols} style={{ textAlign: 'center', color: 'var(--muted)', padding: 28, fontSize: 13 }}>{tr('กำลังโหลด...')}</td></tr>
            ) : users.length === 0 ? (
              <tr><td colSpan={nCols} style={{ textAlign: 'center', color: 'var(--muted)', padding: 28, fontSize: 13 }}>{tr('ไม่พบข้อมูลผู้ใช้')}</td></tr>
            ) : view.length === 0 ? (
              <tr><td colSpan={nCols} style={{ textAlign: 'center', color: tableIssue && !q ? 'var(--green)' : 'var(--muted)', padding: 28, fontSize: 13 }}>
                {tableIssue && !q ? tr("✓ ไม่มีบัญชีค้างเรื่องนี้แล้ว") : tr("ไม่พบ user ที่ตรงกับตัวกรอง — ลองล้างตัวกรอง")}</td></tr>
            ) : view.map(u => {
              const rc      = ROLES.find(r => r.value === u.role);
              const lineName = lines.find(l => l.id === u.line_id)?.name || '—';
              const ch = chainOf ? chainOf(u) : { spg: null, company: null, plant: null, department: null };
              const cell = (v) => <span style={{ color: v ? 'var(--text)' : 'var(--muted)' }}>{v || '—'}</span>;
              return (
                <tr key={u.id} {...(pick ? pick.row(u, openEdit) : {})}>
                  <td className="tbl-grow">
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{u.full_name || <span style={{ color: 'var(--muted)', fontWeight: 400 }}>{tr('ไม่ระบุชื่อ')}</span>}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>{u.email}</div>
                    {/* 🩺 ปัญหาของบัญชีนี้ — ต้องแก้ = แดง 1 บรรทัด/เรื่อง (ผิดอะไร → ทางแก้)
                        ข้อมูลประกอบ = บรรทัดเทาบรรทัดเดียว (รายละเอียดอยู่ใน title) · ไม่มีอะไร = ไม่วาด */}
                    {(() => {
                      const iss = review ? issueIdx.byUser[u.id] : null;
                      if (!iss?.length) return null;
                      const fx = iss.filter(i => i.sev === SEV_FIX);
                      const inf = iss.filter(i => i.sev !== SEV_FIX);
                      return (
                        <div style={{ marginTop: 3, display: 'flex', flexDirection: 'column', gap: 1, maxWidth: 320 }}>
                          {fx.map(i => (
                            <div key={i.key} title={i.line} style={{ fontSize: 11, color: 'var(--red)', lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              <Icon glyph={i.icon} size="1em" /> <b>{tr(i.chip)}</b> <span style={{ color: 'var(--text2)' }}>— {tr(i.fix)}</span>
                            </div>
                          ))}
                          {inf.length > 0 && (
                            <div title={inf.map(i => i.line).join('\n')} style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.4 }}>
                              <Icon glyph="ℹ️" size="1em" /> {inf.map(i => i.chip + (i.detail ? ` (${i.detail})` : '')).join(' · ')}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td style={{ textAlign: 'center', fontSize: 13, color: u.position ? 'var(--text)' : 'var(--muted)' }}>
                    {u.position ? positionLabel(u.position) : '—'}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <span style={{
                      padding: '3px 10px', borderRadius: 'var(--r-xs)', fontSize: 11, fontWeight: 700,
                      background: rc ? `${tint(rc.color, 'dim')}` : 'var(--bg3)',
                      color:      rc ? rc.color        : 'var(--text2)',
                      border:     `1px solid ${rc ? rc.color + '44' : 'var(--border2)'}`,
                    }}>
                      {u.role ? roleLabel(u.role) : '—'}
                    </span>
                  </td>
                  {showUpper && <td style={{ textAlign: 'center', fontSize: 13 }}>{cell(ch.spg)}</td>}
                  {/* 🏭 ไม่รู้โรงงาน = เขียนว่าไม่รู้ ห้ามเว้นว่าง */}
                  {showUpper && (
                    <td style={{ textAlign: 'center', fontSize: 13, fontWeight: 600 }}>
                      {ch.plant || ch.company || <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--amber)' }}>{tr('ไม่รู้โรงงาน')}</span>}
                    </td>
                  )}
                  <td className="tbl-grow" style={{ width: '14%', textAlign: 'center', fontSize: 13, color: (u.sections?.length || u.section) ? 'var(--text)' : 'var(--muted)' }}>
                    {u.sections?.length ? u.sections.join(', ') : (u.section || '—')}
                    {/* 💰 ชั้นสิทธิ์ที่ 3 แกน CC — บัญชีที่ตั้งแล้ว "ชนะ" ส่วนงานข้างบน ⇒ ต้องเห็นจากลิสต์
                        ไม่งั้นแอดมินอ่านคอลัมน์นี้แล้วเข้าใจผิดว่าขอบเขตที่แก้ได้คือส่วนงานที่เขียนอยู่ */}
                    {u.all_units === true && (
                      <div title={tr("ใบผ่านข้ามหน่วย (profiles.all_units) — แก้ข้อมูลได้ทั้งโรงงาน ไม่ว่าส่วนงาน/CC จะตั้งอะไรไว้")}
                        style={{ fontSize: 11, fontWeight: 700, color: 'var(--amber)', marginTop: 2 }}>
                        <Icon glyph="🌐" size="1em" /> {tr("ใบผ่านข้ามหน่วย")}
                      </div>
                    )}
                    {(() => {
                      const own = (u.resp_cost_centers || []).filter(Boolean);
                      if (own.length) return (
                        <div title={`${tr("ตั้งเองที่ช่อง ④ — ชนะส่วนงาน")}: ${own.join(' · ')}`}
                          style={{ fontSize: 11, fontWeight: 700, color: 'var(--green)', marginTop: 2 }}>
                          CC {own.length} {tr("รหัส · ตั้งเอง")}
                        </div>
                      );
                      /* ไม่ได้ติ๊กเอง = ใช้ CC ของส่วนงานตามผัง — โชว์ให้เห็นว่าลิงก์กัน (ไม่ใช่ "ไม่มี") */
                      const units = u.sections?.length ? u.sections : (u.section ? [u.section] : []);
                      const derived = [...new Set(units.map(ccOfUnitName).filter(Boolean))];
                      if (!derived.length) return null;
                      return (
                        <div title={`${tr("รหัสของส่วนงานตามผังองค์กร (ไม่ได้ตั้งเอง")}): ${derived.join(' · ')}`}
                          style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', marginTop: 2 }}>
                          {derived.join(' · ')} · {tr("จากผัง")}
                        </div>
                      );
                    })()}
                  </td>
                  <td style={{ textAlign: 'center', fontSize: 13 }}>{cell(ch.department)}</td>
                  <td style={{ fontSize: 13, color: u.line_id ? 'var(--text)' : 'var(--muted)' }}>
                    {lineName}
                  </td>
                  <td style={{ textAlign: 'center', fontSize: 13, color: u.team ? 'var(--text)' : 'var(--muted)', whiteSpace: 'nowrap' }}>
                    {u.team ? `Team ${u.team}` : '—'}
                  </td>
                  <td style={{ textAlign: 'center', fontSize: 12, color: u.created_at ? 'var(--text2)' : 'var(--muted)', whiteSpace: 'nowrap' }}>
                    {u.created_at ? new Date(u.created_at).toLocaleDateString(dateLocale(), { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: '2-digit' }) : '—'}
                  </td>
                  {/* 🕵️ เข้าใช้ล่าสุด — "ไม่เคยเข้าใช้" กับ "อ่านไม่ได้" ต้องเขียนต่างกัน (accountActivity.js) */}
                  {review && (() => {
                    const a = activityOf(u.last_sign_in_at, { now: nowMs });
                    return (
                      <td style={{ textAlign: 'center', fontSize: 12, color: activityTone(a.state),
                        fontWeight: a.state === 'never' ? 700 : 400, whiteSpace: 'nowrap' }}
                        title={u.last_sign_in_at
                          ? new Date(u.last_sign_in_at).toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok' })
                          : (a.state === ACT_UNKNOWN ? tr("อ่าน auth.users ไม่ได้ — ไม่ใช่ว่าไม่เคยเข้า") : tr("ยังไม่เคย login เลยแม้ครั้งเดียว"))}>
                        {a.state === ACT_UNKNOWN ? '—' : a.text}
                      </td>
                    );
                  })()}
                  {!byBar && <td style={{ textAlign: 'center' }}>
                    <button
                      onClick={() => openEdit(u)}
                      style={{ padding: '5px 12px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 600, border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--text2)', cursor: 'pointer' }}
                    >
                      {tr('แก้ไข')}
                    </button>
                  </td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
  );
}
