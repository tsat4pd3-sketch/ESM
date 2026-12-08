/* 📦 OrgTv ของหน้า /manpower-board (แยกจาก `src/pages/ManpowerBoard.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useMemo } from 'react';
import BoardPager from '../../components/BoardPager';
import useFitHeight from '../../utils/useFitHeight';
import { clampPage } from '../../utils/boardPager';
import { positionLabel } from '../../utils/positions';
import { paginateTv, tvCardCapacity, shiftMeta } from '../../utils/manpowerBoard';
import { tr as trI18n } from '../../utils/i18n';
import { AttendDot, Counter, EmptySlot, HelperTag, Photo, RoleTag, slotText, topSkills, useAutoPage, useWidth } from './shared';
import { OrgTab } from './OrgTab';

/* ═════════════════════════ 📺 ผังกำลังคน — โหมดจอ TV ═════════════════════════ */
/* กติกา (UI §6.23): ไม่เลื่อน · ที่ไม่พอ = แบ่งหน้า (ห้ามบีบการ์ด) · BoardPager ของกลาง · เปลี่ยนหน้าเองทุก 20 วิ
   การ์ด/แถบหัวขนาดคงที่ ⇒ นับความจุได้แน่นอน (`tvCardCapacity`) แล้วให้ `paginateTv` ตัดหน้า (pure + เทส) */
const TV_CARD = { w: 136, h: 128 };
const TV_TOP_H = 64, TV_DEPT_H = 56, TV_COLHEAD_H = 50, TV_GAP = 8;

/** ชิปคนแบบบรรทัดเดียว (แถบหัวจอ TV) */
function MiniPerson({ p }) {
  return (
    <div title={`${p.name} · ${positionLabel(p.position) || ''}${p.acting ? ` · ${trI18n("รักษาการ (สังกัดจริง")} ${p.acting.nodeName || '—'}${p.acting.costCenter ? ` · CC ${p.acting.costCenter}` : ''})` : ''}`}
      style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '0 1 auto', minWidth: 0, maxWidth: 220 }}>
      <Photo p={p} size={26} />
      <div style={{ minWidth: 0, lineHeight: 1.2 }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
        {/* 🎖️ จอ TV ไม่มีที่ให้เขียนยาว — แทนตำแหน่งด้วย "รักษาการ · บ้านจริง" ไปเลย
            (ป้ายที่ตัดทิ้งเพราะพื้นที่ไม่พอ = คนอ่านผังเข้าใจว่าเขาย้ายมาสังกัดแล้ว) */}
        <div style={{ fontSize: 11, color: p.acting ? 'var(--amber)' : 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {p.acting ? `🎖️ ${trI18n("รักษาการ")}${p.acting.nodeName ? ` · ${p.acting.nodeName}` : ''}` : positionLabel(p.position)}
        </div>
      </div>
    </div>
  );
}

function TvCard({ p, skills }) {
  const top = topSkills(skills.byEmp[p.id], 2);
  return (
    <div style={{ width: TV_CARD.w, height: TV_CARD.h, overflow: 'hidden', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 6,
      background: 'var(--card-surf)', display: 'flex', flexDirection: 'column', gap: 3 }}>
      <div style={{ display: 'flex', gap: 6, minWidth: 0 }}>
        <Photo p={p} size={34} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.name}</div>
          <div style={{ fontSize: 11, color: 'var(--muted)' }}>{p.employee_id_code || ''}</div>
        </div>
      </div>
      <AttendDot p={p} />
      <HelperTag p={p} />
      {top.length ? top.map(s => {
        const d = skills.defs[s.skill_name];
        return (
          <div key={s.skill_name} title={`${d?.label || s.skill_name}: ${s.score}`}>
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

export function OrgTv({ board, depts, skills }) {
  const [ref, fitH] = useFitHeight(48, 360);
  const w = useWidth(ref);
  const areaH = (fitH || 0) - TV_TOP_H - TV_DEPT_H - TV_COLHEAD_H - TV_GAP * 3 - 16;
  const pages = useMemo(() => paginateTv(depts, (nCols) => tvCardCapacity({
    areaW: w, areaH, nCols, cardW: TV_CARD.w, cardH: TV_CARD.h, colPad: 16, colGap: TV_GAP,
  })), [depts, w, areaH]);
  const [page, setPage] = useAutoPage(pages.length);
  const pi = clampPage(page, pages.length);
  const pg = pages[pi];

  // ที่ไม่พอจริงๆ (มือถือ/จอเตี้ย) = ถอยไปโหมดเลื่อน — ซื่อสัตย์กว่าบีบจนอ่านไม่ออก (UI §6.23 ข้อ 7)
  // ⚠️ กล่องที่ผูก ref ต้องเป็น element เดิมทั้ง 2 โหมด — สลับ element = ตัววัดเฝ้าตัวที่หลุดจากจอแล้ว
  // จอแคบกว่าแท็บเล็ต (มือถือ) ไม่ใช่จอ TV — คอลัมน์ทีมเหลือการ์ดเดียว แถบหัวอ่านไม่ออก ⇒ โหมดเลื่อน
  const fallback = w > 0 && (fitH == null || w < 768);
  const t = board.totals;
  const d = pg?.dept;
  return (
    <>
      <div ref={ref} style={fallback ? undefined : { height: fitH || undefined, overflow: 'clip', display: 'flex', flexDirection: 'column', gap: TV_GAP }}>
        {fallback ? (
          <>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>{trI18n('จอนี้เล็กเกินกว่าจะแบ่งหน้าแบบจอ TV ได้ — แสดงแบบเลื่อนแทน')}</div>
            <OrgTab board={board} depts={depts} skills={skills} />
          </>
        ) : (<>
        {/* แถบหัวผังส่วนงาน — สูงคงที่ คนเยอะเกินถูกตัด (ดูครบได้ที่โหมดปกติ) */}
        <div className="card" style={{ height: TV_TOP_H, flexShrink: 0, padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 14, overflow: 'hidden' }}>
          <RoleTag nowrap>{board.section.name}</RoleTag>
          <div style={{ display: 'flex', gap: 14, flex: 1, minWidth: 0, overflow: 'hidden' }}>
            {[...board.top, ...board.support].map(p => <MiniPerson key={p.id} p={p} />)}
          </div>
          <Counter label={trI18n('แผน')} value={t.plan} />
          <Counter label={trI18n('ในทะเบียน')} value={t.ops} sub={trI18n('เฉพาะพนักงาน')} />
          <Counter label={trI18n('มาวันนี้')} value={t.present} tone="var(--green)" />
        </div>
        {!d ? <div className="card" style={{ padding: 24, color: 'var(--muted)' }}>{trI18n('ส่วนงานนี้ยังไม่มีพนักงานหน้างานในทะเบียน')}</div> : (
          <>
            <div style={{ height: TV_DEPT_H, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 14, overflow: 'hidden' }}>
              <RoleTag nowrap>{trI18n('หัวหน้าแผนก')} {d.name}{pg.parts > 1 ? ` · ${trI18n("ส่วนที่")} ${pg.part + 1}/${pg.parts}` : ''}</RoleTag>
              <div style={{ display: 'flex', gap: 14, flex: 1, minWidth: 0, overflow: 'hidden' }}>
                {d.heads.map(p => <MiniPerson key={p.id} p={p} />)}
                {d.techs.length > 0 && <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap', alignSelf: 'center' }}>{trI18n('ช่างประจำไลน์')} {d.techs.length}:</span>}
                {d.techs.map(p => <MiniPerson key={p.id} p={p} />)}
                {d.borrowed.length > 0 && <span style={{ fontSize: 12, color: 'var(--blue)', fontWeight: 700, whiteSpace: 'nowrap', alignSelf: 'center' }}>{trI18n('ยืมมาช่วย')} {d.borrowed.length}:</span>}
                {d.borrowed.map(p => <MiniPerson key={p.id} p={p} />)}
                {/* 🏃 คนวิ่งข้ามแผนก — ไม่นับเป็นกำลังคนของแผนกนี้ (เทา ไม่ใช่สีบริบทฟ้าของคนยืม) */}
                {d.flex.length > 0 && <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 700, whiteSpace: 'nowrap', alignSelf: 'center' }}>{trI18n('วิ่งข้ามมาช่วย')} {d.flex.length}:</span>}
                {d.flex.map(p => <MiniPerson key={p.id} p={p} />)}
              </div>
              <Counter label={trI18n('แผน เช้า/ดึก')} value={d.planTotal == null ? null : `${d.plan.day ?? '–'}/${d.plan.night ?? '–'}`} />
              <Counter label={trI18n('ในทะเบียน')} value={d.opsTotal} sub={trI18n('เฉพาะพนักงาน')} />
              <Counter label={trI18n('มาวันนี้')} value={d.present} tone="var(--green)" />
            </div>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: TV_GAP }}>
              {pg.cols.map(({ col: c, items, more }) => {
                const sm = shiftMeta(c.shift);
                return (
                  <div key={c.team || '-'} style={{ flex: '1 1 0', minWidth: 0, border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 8, background: 'var(--bg2-surf)', overflow: 'hidden' }}>
                    <div style={{ height: TV_COLHEAD_H, display: 'flex', flexDirection: 'column', justifyContent: 'center', overflow: 'hidden' }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', whiteSpace: 'nowrap' }}>
                        <strong style={{ fontSize: 15 }}>{c.team ? `${trI18n("ทีม")} ${c.team}` : trI18n("ไม่ระบุทีม")}</strong>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: sm.color }}>● {c.shift ? `${trI18n(sm.label)}${trI18n("วันนี้")}` : trI18n(sm.label)}</span>
                        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--muted)' }}>{c.ops.length} {trI18n('คน')}{slotText(c)}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {trI18n("หัวหน้ากลุ่ม")}: {c.leaders.length ? c.leaders.map(p => p.name).join(', ') : trI18n("— ยังไม่มีในทะเบียน")}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignContent: 'flex-start' }}>
                      {items.map((it, i) => it.kind === 'op'
                        ? <TvCard key={it.p.id} p={it.p} skills={skills} />
                        : <div key={`s${i}`} style={{ width: TV_CARD.w }}><EmptySlot station={it.station} h={TV_CARD.h} /></div>)}
                      {!items.length && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('— ไม่มีการ์ดในส่วนนี้ —')}</span>}
                    </div>
                    {more > 0 && <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>{trI18n('ต่อหน้าถัดไปอีก')} {more} {trI18n('ใบ ▶')}</div>}
                  </div>
                );
              })}
            </div>
          </>
        )}
        </>)}
      </div>
      {!fallback && <BoardPager page={pi} count={pages.length} onPage={setPage}
        labels={pages.map(x => `${x.dept.name}${x.parts > 1 ? ` (${x.part + 1}/${x.parts})` : ''}`)} />}
    </>
  );
}
