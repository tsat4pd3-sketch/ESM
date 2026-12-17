/* 🪪 worklist ตัวตนบัญชี × ฐานพนักงาน ของหน้า /add-user — ย้ายจาก AddUser.jsx (2026-12-10 · เรียกเป็นฟังก์ชันตรงตำแหน่งเดิม โครง React ไม่เปลี่ยน) */
import { unlinkedTriage, routeHint } from '../../utils/identityMatch';
import { tr } from '../../utils/i18n';
import { identityDiff, identityFallbacks, dualMeaningInfo } from '../../utils/identitySync';
import { roleLabel } from '../../utils/roleMeta';
import { positionLabel } from '../../utils/positions';

export function renderIdentityQueue({ emps, syncFromEmployee, users, empById, openWl, idText, triBusy, linkEmployee, openEdit, markShared }) {
        /* 🪪 เทียบครบทุกช่องที่เก็บ 2 ที่ ผ่าน identityDiff() (`utils/identitySync.js` · มีเทส)
           เดิมเทียบแค่ team+line ⇒ section/position/org_node เพี้ยนเงียบ (วัด 06/10: 8/8/6 ใบ) */
        const mism = users
          .map(u => ({ u, e: u.employee_id ? empById[u.employee_id] : null }))
          .map(x => ({ ...x, diff: identityDiff(x.u, x.e) }))
          .filter(x => x.diff.length);
        /* 🪪 แยก 3 กองผ่านของกลาง — "บัญชีกลางไม่ผูกตัวตน = ถูกต้องแล้ว" ห้ามนับเป็นงานค้าง */
        const tri = unlinkedTriage(users, emps);
        const unset = tri.queue;
        /* 🐞 03/11: เดิมมีบรรทัด `if (!mism && !queue && !personUnlinked) return null` ตรงนี้
           ⇒ บัญชีที่มีแต่ "ฐานพนักงานยังไม่กรอก" หรือ "คนละตำแหน่ง" กดชิปแล้ว **ไม่กางอะไรเลย**
           (ตัวนับบอกว่ามี แต่รายชื่อไม่ขึ้น) · แต่ละกองข้างล่างเช็คความว่างของตัวเองอยู่แล้ว
           · และ `personUnlinked` ไม่เคยมีชิปของตัวเอง (โผล่เฉพาะท้ายกอง unknown ตอน queue > 0) */
        // กางเฉพาะกองที่กดไว้ (จำนวนทุกกองยังอยู่บนแถบสรุปด้านบนเสมอ)
        if (!['mismatch', 'fallback', 'dual', 'unknown', 'unlinked'].includes(openWl)) return null;
        return (
          <div className="card" style={{ marginBottom: 12, padding: 12, borderLeft: '3px solid var(--amber)' }}>
            {openWl === 'unlinked' && tri.personUnlinked.length > 0 && (
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--red)', marginBottom: 4 }}>
                  {tr("บัญชีของคนแต่ยังไม่ผูกพนักงาน")} · {tri.personUnlinked.length} {tr("บัญชี")}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
                  {tr("ทีม/ไลน์/ส่วนงานของบัญชีเหล่านี้มาจากค่าที่แอดมินกรอกเอง — ผูกพนักงานแล้วระบบจะอ่านจากฐานพนักงานแทน")}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {tri.personUnlinked.map(({ u }) => (
                    <div key={u.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
                      background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '5px 9px' }}>
                      <b style={{ minWidth: 150 }}>{u.full_name || u.email || '—'}</b>
                      <button type="button" onClick={() => openEdit(u)}
                        style={{ width: 'auto', marginLeft: 'auto', fontSize: 11, padding: '3px 10px', cursor: 'pointer' }}>
                        {tr('แก้ไข → เลือกพนักงาน')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {mism.length > 0 && openWl === 'mismatch' && (
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--amber)', marginBottom: 6 }}>
                  ⚠️ {tr("ตัวตนไม่ตรงกับฐานข้อมูลพนักงาน")} · {mism.length} {tr("บัญชี")}
                </div>
                {/* เหลือเฉพาะ ทีม/ไลน์/ส่วนงาน = ค่าเดียวกันแท้ๆ ที่เก็บ 2 ที่ ⇒ ต่าง = ผิดจริง
                    ตำแหน่ง/หน่วยในผัง ย้ายไปชั้น "คนละความหมาย" แล้ว (ดู utils/identitySync.js) */}
                <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 8, lineHeight: 1.5 }}>
                  {tr("ระบบ")}<b>{tr('ใช้ค่าจากฐานพนักงานแล้ว')}</b> ({tr("หัวหน้าแผนกเป็นคนดูแล) — ค่าในบัญชีที่ต่างอยู่คือค่าเก่าที่ไม่ถูกใช้ · กดปุ่มเพื่อล้างให้ตรงกัน จะได้ไม่สับสนตอนเปิดดู")}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {mism.map(({ u, diff }) => (
                    <div key={u.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap', fontSize: 12, background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '6px 9px' }}>
                      <b style={{ minWidth: 150 }}>{u.full_name}</b>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 300px', minWidth: 0 }}>
                        {diff.map(d => (
                          <div key={d.key} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ color: 'var(--muted)', minWidth: 72 }}>{tr(d.label)}</span>
                            <span style={{ color: 'var(--muted)' }}>{tr('บัญชี:')} {idText(d.key, d.acct)}</span>
                            <span style={{ color: 'var(--green)' }}>{tr('→ ฐานพนักงาน:')} {idText(d.key, d.emp)}</span>
                          </div>
                        ))}
                      </div>
                      <button type="button" onClick={() => syncFromEmployee(u)}
                        style={{ width: 'auto', marginLeft: 'auto', fontSize: 11, padding: '3px 10px', cursor: 'pointer' }}>
                        {tr('ใช้ค่าจากฐานพนักงาน')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {(() => {
              // ⚠️ ผูกแล้วแต่ฐานพนักงานเว้นช่องนั้นว่าง → ระบบตกกลับไปใช้ค่าในบัญชี
              //    ต้องเห็นบนจอ ไม่งั้นเข้าใจผิดว่า single source แล้วทั้งที่ยังไม่ใช่
              /* ครบทุกช่องเหมือนกัน ผ่าน identityFallbacks() — เดิมดูแค่ team/line */
              const fb = users
                .map(u => ({ u, miss: identityFallbacks(u, u.employee_id ? empById[u.employee_id] : null) }))
                .filter(x => x.miss.length);
              if (!fb.length || openWl !== 'fallback') return null;
              return (
                <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                  <b style={{ color: 'var(--amber)' }}>{tr('ฐานพนักงานยังไม่ได้กรอก ·')} {fb.length} {tr('บัญชี')}</b>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3, lineHeight: 1.5 }}>
                    {fb.map(({ u, miss }) => `${u.full_name} (${miss.map(m => m.label).join('/')})`).join(' · ')}
                    {' '}— {tr("ระบบใช้ค่าเดิมในบัญชีไปก่อน ควรไปกรอกช่องที่วงเล็บไว้ที่หน้าฐานข้อมูลพนักงาน แล้วค่าจะมาจากที่นั่นที่เดียว")}
                  </div>
                </div>
              );
            })()}
            {/* ── 🧭 รักษาการ / ทำงานคนละตำแหน่งกับที่บรรจุ — **ข้อมูล ไม่ใช่ข้อผิดพลาด** (13/10) ──
                user: *"ตำแหน่งจริงที่เค้าเป็นอยู่กับบริษัทคือตามฐานพนักงาน แต่งานที่ตัวเค้าทำ
                คือทำในตำแหน่งตรงกับบัญชี"* ⇒ ต่างกัน = ถูกต้อง · **ห้ามเตือน ห้ามมีปุ่มล้างค่า**
                แต่ต้องเห็นบนจอ ไม่งั้นคนอ่านไม่รู้ว่าทำไมสิทธิ์ไม่ตรงกับตำแหน่งที่บรรจุ */}
            {(() => {
              const dual = users
                .map(u => ({ u, info: dualMeaningInfo(u, u.employee_id ? empById[u.employee_id] : null) }))
                .filter(x => x.info.length);
              if (!dual.length || openWl !== 'dual') return null;
              return (
                <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                  <b style={{ color: 'var(--accent)' }}>{tr('ทำงานคนละตำแหน่งกับที่บริษัทบรรจุ ·')} {dual.length} {tr('บัญชี')}</b>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3, lineHeight: 1.6 }}>
                    <b>{tr('ไม่ใช่ข้อผิดพลาด')}</b> {tr('— 2 ช่องนี้ตอบคนละคำถาม และระบบ')}<b>{tr('ตัดสินสิทธิ์จากตำแหน่งที่ปฏิบัติงาน')}</b>
                    ({tr("ไม่ใช่ที่บรรจุ) จึงไม่มีปุ่มล้างค่า · แก้ตำแหน่งที่ปฏิบัติงานได้ที่ปุ่มแก้ไขบัญชี · แก้ตำแหน่งตามบริษัทที่หน้าฐานข้อมูลพนักงาน")}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 5 }}>
                    {dual.map(({ u, info }) => (
                      <div key={u.id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11 }}>
                        <b style={{ minWidth: 150, color: 'var(--text2)' }}>{u.full_name}</b>
                        {info.map(d => (
                          <span key={d.key} style={{ color: 'var(--muted)' }}>
                            {d.empLabel}: {idText(d.key, d.emp)} · <b style={{ color: 'var(--accent)' }}>
                              {d.acctLabel}: {idText(d.key, d.acct)}</b>
                            {d.undecided ? tr(" (ยังไม่ตัดสิน)") : ''}
                          </span>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
            {/* ── 🪪 คิว "ยังไม่รู้ว่าบัญชีนี้เป็นใคร" (19/10 · คำสั่ง user) ───────────────────
                เดิมบรรทัดนี้บอกแค่ "ยังไม่ระบุประเภทบัญชี · 18 บัญชี" **ไม่มีชื่อ ไม่มีปุ่ม**
                ⇒ แอดมินต้องไปไล่หาเองใน 122 แถว ⇒ ไม่มีใครทำ ค้างมาตลอด
                🔴 วัดแล้ว: จับคู่ชื่ออัตโนมัติแก้ไม่ได้ (ชื่อตรง 1/18) — ปลายทางมี 3 ทาง
                   ⇒ จอต้องเสนอ "ทางไปต่อ" รายใบ ไม่ใช่ปุ่ม "ผูกให้หมด" */}
            {tri.queue.length > 0 && openWl === 'unknown' && (
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--amber)', marginBottom: 4 }}>
                  {tr("ยังไม่รู้ว่าบัญชีนี้เป็นใคร")} · {tri.queue.length} {tr("บัญชี")}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 7, lineHeight: 1.6 }}>
                  {tr("ตัวตน")} (<b>{tr('ทีม / ไลน์ / ส่วนงาน')}</b>) {tr("อ่านจาก")}<b>{tr('ฐานพนักงาน')}</b>{tr("เมื่อผูกแล้ว — ยังไม่ผูก = ใช้ค่าที่แอดมินกรอกไว้ในบัญชี ซึ่งเพี้ยนได้โดยไม่มีใครรู้ (เคสจริง: หัวหน้า 2 คนทีมสลับกัน แล้วเปิดจอเช็คชื่อไม่เห็นกะตัวเอง")})
                  <br />🔴 <b>{tr('ระบบไม่เดาให้')}</b> {tr("ว่าใบไหนเป็นของคนหรือของหน่วยงาน — เสนอตัวเลือกให้ คนกดตัดสิน")}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {tri.queue.map(({ u, tier, rows, confident }) => {
                    const hint = routeHint({ tier, rows, confident });
                    const busy = triBusy === u.id;
                    return (
                      <div key={u.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap',
                        fontSize: 12, background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '6px 9px', opacity: busy ? 0.55 : 1 }}>
                        <div style={{ minWidth: 150, flex: '0 1 190px' }}>
                          <b>{u.full_name || <span style={{ color: 'var(--muted)', fontWeight: 400 }}>{tr('ไม่ระบุชื่อ')}</span>}</b>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                            {roleLabel(u.role)}{u.position ? ` · ${positionLabel(u.position)}` : ''}
                            {u.section ? ` · ${u.section}` : ''}
                          </div>
                        </div>
                        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                          <div style={{ fontSize: 11, color: tier ? 'var(--text2)' : 'var(--amber)', marginBottom: 3 }}>
                            {hint.text}
                          </div>
                          {/* ชื่อที่เจอในทะเบียน — โชว์ "รหัสพนักงาน + ส่วนงาน" ให้แยกคนชื่อซ้ำออกจากกันได้ */}
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {rows.map(e => (
                              <button key={e.id} type="button" disabled={busy}
                                onClick={() => linkEmployee(u, e)}
                                title={`${tr("ผูกบัญชีนี้กับ")} ${e.name} (${e.employee_id_code || tr('ไม่มีรหัส')})`}
                                style={{ width: 'auto', fontSize: 11, padding: '3px 9px', cursor: busy ? 'default' : 'pointer',
                                  borderRadius: 'var(--r-md)', border: `1px solid ${confident ? 'var(--green-line)' : 'var(--border2)'}`,
                                  background: confident ? 'var(--green-dim)' : 'var(--bg2)',
                                  color: confident ? 'var(--green)' : 'var(--text2)', fontWeight: 700 }}>
                                {e.employee_id_code || '—'} · {e.name}
                                {e.section ? <span style={{ fontWeight: 400, opacity: 0.8 }}> · {e.section}</span> : null}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 5, marginLeft: 'auto', flexWrap: 'wrap' }}>
                          {/* ทาง 2: ยังไม่มีชื่อในทะเบียน → โมดัลเดิมมีปุ่ม "＋ เพิ่มคนนี้เข้าฐาน" อยู่แล้ว */}
                          <button type="button" disabled={busy} onClick={() => openEdit(u)}
                            title={tr('เปิดแก้ไขบัญชี — ในโมดัลมีปุ่มเพิ่มคนเข้าฐานพนักงาน ถ้ายังไม่มีชื่อเขา')}
                            style={{ width: 'auto', fontSize: 11, padding: '3px 9px', cursor: busy ? 'default' : 'pointer' }}>
                            {tr('เปิดแก้ไข / เพิ่มเข้าฐาน')}
                          </button>
                          {/* ทาง 3: ไม่ใช่คน (จอ TV / ประจำเครื่อง / บัญชีทดสอบ) */}
                          <button type="button" disabled={busy} onClick={() => markShared(u)}
                            title={tr('จอ TV หรือบัญชีประจำเครื่อง = บัญชีกลาง ไม่ต้องผูกตัวตน')}
                            style={{ width: 'auto', fontSize: 11, padding: '3px 9px', cursor: busy ? 'default' : 'pointer',
                              background: 'var(--bg2)', border: '1px solid var(--border2)', color: 'var(--text2)' }}>
                            {tr('เป็นบัญชีกลาง')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {/* 🔴 ตัวเลขต้องพูดให้ตรง — บัญชีกลางที่ไม่ผูกตัวตน **ถูกต้องแล้ว** ห้ามนับเป็นงานค้าง */}
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 7, lineHeight: 1.6,
                  borderTop: '1px dashed var(--border)', paddingTop: 6 }}>
                  {tr("นอกคิวนี้")}: <b>{tri.sharedOk.length}</b> {tr("บัญชีกลาง (จอ TV / ประจำเครื่อง")}) —
                  <b> {tr('ไม่ผูกตัวตนถูกต้องแล้ว ไม่ใช่งานค้าง')}</b>
                  {tri.personUnlinked.length > 0 && (
                    <> · <b style={{ color: 'var(--red)' }}>⚠ {tri.personUnlinked.length} {tr('บัญชีติดป้ายว่าเป็นของคนแต่ยังไม่ผูกตัวตน')}</b>
                      {' '}({tri.personUnlinked.map(x => x.u.full_name || x.u.email).join(' · ')})
                      {' '}{tr('— เปิดแก้ไขแล้วเลือกคนให้ครบ')}</>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      }
