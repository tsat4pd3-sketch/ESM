/* 📦 OrgTab ของหน้า /manpower-board (แยกจาก `src/pages/ManpowerBoard.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { positionLabel } from '../../utils/positions';
import { shiftMeta } from '../../utils/manpowerBoard';
import { tr as trI18n } from '../../utils/i18n';
import { AttendDot, Counter, EmptySlot, HelperTag, Photo, RoleTag, SHIFT_TOKEN, slotText, topSkills } from './shared';
import Icon from '../../components/Icon';

/** 🏃 ป้ายคนวิ่งข้ามแผนก — "ไปช่วยประจำ" ไม่ใช่ "ยืมวันนี้" และไม่ใช่ "ย้ายสังกัด"
 *  วาดจาง + ชี้บ้านจริง ท่าเดียวกับแถวทางลัดของเมนู (`alsoIn` = ทางลัด ไม่ใช่บ้านที่สอง · UI §4.5)
 *  🔴 ต้องเขียน cost center ของบ้านจริงไว้ด้วย — คนอ่านบอร์ดจะได้ไม่คิดว่าค่าแรงมาลงที่แผนกนี้ */
function FlexTag({ p }) {
  const f = p.flexFrom;
  if (!f) return null;
  const home = f.nodeName || trI18n("หน่วยอื่น");
  const cc = f.costCenter ? ` · cost center ${f.costCenter}` : '';
  return (
    <span data-tip={`${trI18n("ต้นสังกัด")}: ${home}${cc}${f.note ? ` · ${f.note}` : ''} — ${trI18n("มาช่วยแผนกนี้ประจำ ไม่ได้ย้ายสังกัด และไม่นับเป็นกำลังคนของแผนกนี้")}`}
      style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
      ↗ {trI18n("ต้นสังกัด")} {home}
    </span>
  );
}

/** ชิปคนระดับหัวหน้า — รูป + ชื่อ + ตำแหน่ง */
/* 🎖️ ป้ายรักษาการ — **ต้องเขียนบ้านจริง + cost center ของบ้านจริงเสมอ**
   ไม่งั้นคนอ่านผังจะเข้าใจว่าเขาย้ายมาสังกัดหน่วยนี้แล้ว (ซึ่งไม่ใช่ · ค่าแรงยังลงหน่วยเดิม)
   Andon เหลือง = นิ่ง ไม่กระพริบ (UI-CONVENTIONS) — นี่คือข้อเท็จจริง ไม่ใช่ alarm */
function ActingNote({ a }) {
  const where = [a?.nodeName, a?.costCenter && `CC ${a.costCenter}`].filter(Boolean).join(' · ');
  return (
    <div style={{ fontSize: 11, color: 'var(--amber)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
      data-tip={`${trI18n("รักษาการ — สังกัดจริงและ cost center ยังอยู่ที่")} ${where || trI18n('หน่วยเดิม')}${a?.note ? ` · ${a.note}` : ''}`}>
      <Icon glyph="🎖️" size="1em" /> {trI18n("รักษาการ")}{where ? ` · ${trI18n("สังกัด")} ${where}` : ''}
    </div>
  );
}

function PersonChip({ p }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 6, border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'var(--card-surf)', minWidth: 0, maxWidth: '100%' }}>
      <Photo p={p} size={34} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
        <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{positionLabel(p.position) || trI18n("ไม่ระบุตำแหน่ง")}{p.team ? ` · ${trI18n("ทีม")} ${p.team}` : ''}{p.external && p.department ? ` · ${trI18n("สังกัด")} ${p.department}` : ''}</div>
        {p.linkedLines?.length > 0 && (
          <div style={{ fontSize: 11, color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} data-tip={`${trI18n("ช่างประจำไลน์")}: ${p.linkedLines.join(', ')}`}>{p.linkedLines.join(', ')}</div>
        )}
        {p.acting && <ActingNote a={p.acting} />}
        <AttendDot p={p} />
      </div>
    </div>
  );
}

/** 🧭 ป้าย "ทำงานคนละตำแหน่งกับที่บริษัทบรรจุ" — 2026-10-14 · คำสั่ง user
 *  บอร์ดจัดแถวด้วย**ตำแหน่งที่ปฏิบัติงาน** ⇒ คนที่ยืนคนละแถวกับที่บรรจุต้องอธิบายได้ว่าทำไม
 *  (ไม่งั้นคนดูบอร์ดเทียบกับทะเบียน HR แล้วคิดว่าระบบจัดผิด) · ธงมาจาก `isActingPosition()`
 *  ⚠️ ไม่ใช่ความผิดพลาด = **ห้ามใช้สีเตือน** · ฟอนต์ 11 = พื้นขั้นต่ำของจอ TV (ด่าน font-min-11) */
function ActingTag({ p }) {
  if (!p?.acting) return null;
  return (
    <span data-tip={`${trI18n("ตำแหน่งตามบริษัท")}: ${positionLabel(p.company_position) || p.company_position || '—'}`}
      style={{ fontSize: 11, color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
      {trI18n("ทำหน้าที่")} {positionLabel(p.position) || p.position}
    </span>
  );
}

function SkillCard({ p, skills }) {
  const top = topSkills(skills.byEmp[p.id], 3);
  return (
    <div data-tip={`${p.name}${p.employee_id_code ? ` (${p.employee_id_code})` : ''}`} style={{
      border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 6, background: 'var(--card-surf)',
      display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 6, minWidth: 0 }}>
        <Photo p={p} size={36} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.name}</div>
          <div style={{ fontSize: 11, color: 'var(--muted)' }}>{p.employee_id_code || ''}</div>
        </div>
      </div>
      <AttendDot p={p} />
      <HelperTag p={p} />
      <FlexTag p={p} />
      <ActingTag p={p} />
      {p.unknownPos && <span style={{ fontSize: 11, color: 'var(--amber)' }} data-tip={trI18n('ตำแหน่งนี้ไม่อยู่ในทะเบียนตำแหน่ง — แก้ที่ /operator')}>⚠️ {p.position}</span>}
      {top.length ? top.map(s => {
        const d = skills.defs[s.skill_name];
        return (
          <div key={s.skill_name} data-tip={`${d?.label || s.skill_name}: ${s.score}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, gap: 4 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trI18n(d?.label) || s.skill_name}</span>
              <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--muted)' }}>{s.score}</span>
            </div>
            <div style={{ height: 4, borderRadius: 'var(--r-xs)', background: 'var(--bg3)' }}>
              <div style={{ width: `${Math.min(100, s.score || 0)}%`, height: '100%', borderRadius: 'var(--r-xs)', background: d?.color || 'var(--accent)' }} />
            </div>
          </div>
        );
      }) : <span style={{ fontSize: 11, color: 'var(--muted)' }}>{trI18n('ยังไม่มีคะแนน skill')}</span>}
    </div>
  );
}

const CARD_GRID = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 6, alignItems: 'start' };
// แถวชิปหัวหน้า — min(100%, …) กันล้นจอมือถือ (ชิปกว้าง 200 บนจอ 390 − padding = ล้น)
const CHIP_GRID = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 200px), 1fr))', gap: 6, alignItems: 'start' };

function TeamColumn({ c, skills }) {
  const sm = shiftMeta(c.shift);
  const slots = c.slots || 0;
  return (
    <div style={{ flex: '1 1 260px', minWidth: 0, maxWidth: '100%', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 8, background: 'var(--bg2-surf)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
        <RoleTag>{trI18n('หัวหน้ากลุ่ม')}</RoleTag>
        <strong style={{ fontSize: 14 }}>{c.team ? `${trI18n("ทีม")} ${c.team}` : trI18n("ไม่ระบุทีม")}</strong>
        <span style={{ fontSize: 12, fontWeight: 700, color: SHIFT_TOKEN[c.shift] || 'var(--muted)' }}>● {c.shift ? `${trI18n(sm.label)}${trI18n("วันนี้")}` : trI18n(sm.label)}</span>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--muted)' }}>
          {c.ops.length} {trI18n('คน')}{slotText(c)}
        </span>
      </div>
      {c.leaders.length
        ? <div style={{ display: 'grid', gap: 4, marginBottom: 6 }}>{c.leaders.map(p => <PersonChip key={p.id} p={p} />)}</div>
        : <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>{trI18n('ยังไม่มีหัวหน้ากลุ่มในทะเบียน')}</div>}
      <div style={CARD_GRID}>
        {c.ops.map(p => <SkillCard key={p.id} p={p} skills={skills} />)}
        {Array.from({ length: slots }, (_, i) => <EmptySlot key={`e${i}`} station={c.slotStations?.[i]} />)}
      </div>
    </div>
  );
}

export function OrgTab({ board, depts, skills }) {
  const t = board.totals;
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {/* หัวผัง: ผจก./หัวหน้าส่วน + ทีมสนับสนุน + ตัวนับ */}
      <div className="card" style={{ padding: 12, display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <RoleTag>{trI18n('ผู้จัดการ / หัวหน้าส่วน ·')} {board.section.name}</RoleTag>
          <div style={{ ...CHIP_GRID, marginTop: 6 }}>
            {board.top.length ? board.top.map(p => <PersonChip key={p.id} p={p} />)
              : <span style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ยังไม่มีผู้จัดการ/หัวหน้าส่วนในทะเบียนส่วนงานนี้')}</span>}
          </div>
        </div>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <RoleTag>{trI18n('วิศวกร · เจ้าหน้าที่')}</RoleTag>
          <div style={{ ...CHIP_GRID, marginTop: 6 }}>
            {board.support.length ? board.support.map(p => <PersonChip key={p.id} p={p} />)
              : <span style={{ fontSize: 12, color: 'var(--muted)' }}>—</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'stretch', flex: '1 1 260px', minWidth: 0 }}>
          <Counter label={trI18n('แผน (std 2 กะ)')} value={t.plan} sub={t.plan == null ? trI18n('ยังไม่ตั้ง std') : null} />
          <Counter label={trI18n('ในทะเบียน')} value={t.ops} sub={trI18n('เฉพาะพนักงาน')} />
          <Counter label={trI18n('มาวันนี้')} value={t.present} tone="var(--green)" />
          {t.borrowed > 0 && <Counter label={trI18n('ยืมมาช่วย')} value={t.borrowed} tone="var(--blue)" />}
          {t.flex > 0 && <Counter label={trI18n('วิ่งข้ามมาช่วย')} value={t.flex} sub={trI18n('ไม่นับในทะเบียน')} />}
        </div>
      </div>

      {board.emptyDepts.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ไม่แสดง')} {board.emptyDepts.length} {trI18n('แผนกที่ยังไม่มีพนักงานในทะเบียน:')} {board.emptyDepts.join(' · ')}</div>
      )}
      {!depts.length && <div className="card" style={{ padding: 24, color: 'var(--muted)' }}>{trI18n('ส่วนงานนี้ยังไม่มีพนักงานหน้างานในทะเบียน')}</div>}

      {depts.map(d => (
        <div key={d.key} className="card" style={{ padding: 12 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <RoleTag>{trI18n('หัวหน้าแผนก')} {d.name}</RoleTag>
            <div style={{ ...CHIP_GRID, flex: '1 1 240px', minWidth: 0 }}>
              {d.heads.length ? d.heads.map(p => <PersonChip key={p.id} p={p} />)
                : <span style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ยังไม่มีหัวหน้าแผนกในทะเบียน')}</span>}
            </div>
            <Counter label={trI18n('แผน เช้า/ดึก')} value={d.planTotal == null ? null : `${d.plan.day ?? '–'}/${d.plan.night ?? '–'}`} sub={d.planTotal == null ? trI18n('ยังไม่ตั้ง std ที่ไลน์') : null} />
            <Counter label={trI18n('ในทะเบียน')} value={d.opsTotal} sub={trI18n('เฉพาะพนักงาน')} />
            <Counter label={trI18n('มาวันนี้')} value={d.present} tone="var(--green)" />
            {d.borrowed.length > 0 && <Counter label={trI18n('ยืมมาช่วย')} value={d.borrowed.length} tone="var(--blue)" />}
            {d.flex.length > 0 && <Counter label={trI18n('วิ่งข้ามมาช่วย')} value={d.flex.length} sub={trI18n('ไม่นับในทะเบียน')} />}
          </div>
          {d.stationInfo && (
            <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 8 }}>
              {trI18n("ช่องว่างคิดจากจุดงาน")} {d.stationInfo.planned}/{d.stationInfo.total} {trI18n('จุดที่ตั้งจำนวนคนไว้ (ต้องการ เช้า')} {d.stationInfo.need.day} {trI18n('· ดึก')} {d.stationInfo.need.night} {trI18n("คน")})
              {d.stationInfo.noHome > 0 && <span style={{ color: 'var(--amber)' }}> · ⚠️ {d.stationInfo.noHome} {trI18n('คนยังไม่มีจุดประจำในไลน์ของแผนก — ไม่ถูกนับลงจุดไหน ช่องว่างอาจมากกว่าจริง (ตั้งจุดประจำที่ /management)')}</span>}
            </div>
          )}
          {d.unknownShiftTeams.length > 0 && (
            <div style={{ fontSize: 12, color: 'var(--amber)', marginBottom: 8 }}>
              ⚠️ {trI18n("ทีม")} {d.unknownShiftTeams.join(', ')} {trI18n("ยังไม่ได้ตั้งตารางกะวันนี้ — ไม่รู้ว่าเข้ากะไหน จึงยังไม่คำนวณช่องว่าง (ตั้งที่")} /shift-organize)
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {d.cols.map(c => <TeamColumn key={c.team || '-'} c={c} skills={skills} />)}
          </div>
          {d.borrowed.length > 0 && (
            <div style={{ marginTop: 8 }}>
              {/* 🤝 ไม่นับรวมในทะเบียน/ช่องว่างของแผนก — มาช่วยเฉพาะวันนี้ ต้นสังกัดยังเป็นที่เดิม (UI §6.13) */}
              <span style={{ display: 'inline-block', fontSize: 11.5, fontWeight: 800, padding: '2px 8px', borderRadius: 'var(--r-xs)', background: 'var(--blue)', color: 'var(--accent-ink)' }}>
                {trI18n("ยืมมาช่วยวันนี้")} {d.borrowed.length} {trI18n('คน')}</span>
              <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 8 }}>{trI18n('ไม่นับรวมในทะเบียนของแผนก')}</span>
              <div style={{ ...CARD_GRID, marginTop: 6 }}>
                {d.borrowed.map(p => <SkillCard key={p.id} p={p} skills={skills} />)}
              </div>
            </div>
          )}
          {d.flex.length > 0 && (
            <div style={{ marginTop: 8 }}>
              {/* 🏃 คนวิ่งข้ามแผนก — ทะเบียนถาวร (employee_flex_units) คนละตัวกับยืมรายวัน
                  🔴 ไม่นับรวมในทะเบียน/ช่องว่างของแผนกนี้ · บ้านจริงนับเขาอยู่แล้ว (นับ 2 ที่ = กำลังคนปลอม)
                  🔴 cost center ยังอยู่ที่บ้านจริง — เขียนบนจอเสมอ ห้ามให้คนเข้าใจผิดว่าย้ายสังกัด */}
              <span style={{ display: 'inline-block', fontSize: 11.5, fontWeight: 800, padding: '2px 8px', borderRadius: 'var(--r-xs)', border: '1px solid var(--border2)', background: 'var(--bg2-surf)', color: 'var(--text2)' }}>
                {trI18n("วิ่งข้ามมาช่วยประจำ")} {d.flex.length} {trI18n('คน')}</span>
              <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 8 }}>
                {trI18n("ไม่นับรวมในทะเบียนของแผนก · cost center ยังอยู่ที่หน่วยต้นสังกัด")}
              </span>
              <div style={{ ...CARD_GRID, marginTop: 6 }}>
                {d.flex.map(p => <SkillCard key={p.id} p={p} skills={skills} />)}
              </div>
            </div>
          )}
          {d.techs.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <RoleTag>{trI18n('ช่างเทคนิคประจำไลน์')}</RoleTag>
              <div style={{ ...CHIP_GRID, marginTop: 6 }}>
                {d.techs.map(p => <PersonChip key={p.id} p={p} />)}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
