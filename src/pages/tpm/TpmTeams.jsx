/* ══ 👥 TPM — แท็บแยกตามทีม (/tpm?tab=mc|die|jig|cond|ml · 2026-12-10 · คำสั่ง user "ทำแท็บแยกตามทีมต่อเลย") ══
   ต่อจาก mockup 08/12 — ตอนนี้ใช้ข้อมูลจริงทั้งหมด
   🔴 แย่ลง/MTBF/MTTR/PM = `buildMaintenanceLevels()` ชุดเดียวกับ /pm?tab=levels (lib/maintenanceLevelsData.js) — ห้ามคิดใหม่ในหน้า
   🔴 แบ่งทีม/เรียง/ตัดสินความพร้อม ML = utils/tpmTeams.js · หน้าแค่วาด
   🔴 คะแนนเสี่ยง (ML) ยังไม่เปิด — ช่องนี้บอก "ยังไม่เปิด" + แท็บ ML บอกเหตุผล (ห้ามโชว์ตัวเลขปลอม)
   🔴 ข้อมูลไม่พอ/อ่านไม่ได้ = เขียนบนจอ ห้าม 0 · กรองขอบเขตแล้วต้องบอกว่าซ่อนกี่รายการ */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SortTable from '../../components/SortTable';
import { Link, useNavigate } from 'react-router-dom';
import KpiTile from '../../components/KpiTile';
import NoticeBar from '../../components/NoticeBar';
import { THRESH, WINDOW } from '../../utils/maintenanceLevels';
import { loadMaintenanceLevelsRaw, buildLevelsFromRaw } from '../../lib/maintenanceLevelsData';
import { loadTpmTeamData } from '../../lib/tpmTeamLoad';
import {
  teamTab, moStats, teamRows, teamKpis, TREND_TONE, PM_TONE, AM_TODAY,
  condRows, condKpis, mlStats, mlReadiness, mlByTeam,
} from '../../utils/tpmTeams';
import { usabilityMeta } from '../../utils/machineUsability';
import { ASSET_CLASSES } from '../../utils/qc7';
import { fmtDur } from '../../utils/mtnMetrics';
import { getWorkDate } from '../../utils/workDate';
import { fmtDateTime } from '../../utils/dateFormat';
import { toneVar, toneDim, toneLine } from '../../utils/statusTone';
import { tr, dateLocale } from '../../utils/i18n';

const LIMIT = 200;
const panel = { border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', background: 'var(--card-surf)', padding: 14 };
const kpiRow = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, alignContent: 'start' };
const th = { textAlign: 'left', padding: '8px 10px', fontSize: 12, color: 'var(--muted)', fontWeight: 800, whiteSpace: 'nowrap', background: 'var(--bg2)' };
const thR = { ...th, textAlign: 'right' };
const td = { padding: '7px 10px', fontSize: 13, borderTop: '1px solid var(--border)', verticalAlign: 'middle' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const muted = { fontSize: 12, color: 'var(--muted)' };
const fmtN = (n, d = 0) => (n == null ? '—' : Number(n).toLocaleString(dateLocale(), { maximumFractionDigits: d }));
const fmtPct = (r) => (r == null ? '—' : `${fmtN(r * 100, r < 0.1 ? 1 : 0)}%`);
const fmtYmd = (ymd) => {
  if (!ymd) return '—';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(dateLocale(), { timeZone: 'UTC', day: 'numeric', month: 'short' });
};

function Chip({ tone = 'none', title, children }) {
  return (
    <span title={title} style={{ display: 'inline-block', fontSize: 12, fontWeight: 700, padding: '1px 8px', borderRadius: 'var(--r-md)', whiteSpace: 'nowrap',
      color: toneVar(tone), background: toneDim(tone), border: `1px solid ${toneLine(tone)}` }}>{children}</span>
  );
}

function PanelHead({ title, cap }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 14, fontWeight: 700 }}>{title}</div>
      {cap && <div style={{ ...muted, marginTop: 2 }}>{cap}</div>}
    </div>
  );
}

function Table({ head, children, minWidth = 860 }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <SortTable className="m-cards tbl-line" style={{ width: '100%', borderCollapse: 'collapse', minWidth }}>
        <thead><tr>{head.map((h, i) => (typeof h === 'string' ? <th key={i} style={th}>{h}</th> : <th key={i} style={h.r ? thR : th}>{h.t}</th>))}</tr></thead>
        <tbody>{children}</tbody>
      </SortTable>
    </div>
  );
}

/** ช่องคะแนนเสี่ยง ML — ยังไม่เปิด (ไปแท็บ ML ดูว่าขาดอะไร) */
const MlPending = () => <span style={muted} title={tr('ดูแท็บ "ความพร้อม ML" ว่ายังขาดข้อมูลอะไร')}>{tr('ยังไม่เปิด')}</span>;

/**
 * โหลดชุดของแท็บทีม — 3 ระดับ PM (ชุดเดียวกับ /pm) + ของเสริมของแท็บทีม · โหลดเมื่อเปิดแท็บทีมครั้งแรก
 * แท็บ ML ต้องการใบซ่อมทั้งหมดเพิ่ม (`withMl`) — โหลดเพิ่มเมื่อเปิดแท็บนั้น
 */
export function useTpmTeamData(enabled, withMl, lines) {
  const [st, setSt] = useState({ raw: null, team: null, errors: [], loading: false, ml: false, at: 0 });
  const req = useRef(0);
  const load = useCallback(async (ml) => {
    const id = ++req.current;
    setSt(s => ({ ...s, loading: true }));
    const todayStr = getWorkDate();
    const [lv, team] = await Promise.all([
      loadMaintenanceLevelsRaw({ todayStr }).catch(e => ({ raw: null, errors: [e?.message || String(e)] })),
      loadTpmTeamData({ withMl: ml }).catch(e => ({ errors: [e?.message || String(e)] })),
    ]);
    if (id !== req.current) return;   // คำตอบเก่า (กดโหลดใหม่ระหว่างรอ) — ทิ้ง
    const errors = [...(lv.errors || []).map(x => `${tr('3 ระดับ PM')}: ${x}`), ...(team.errors || [])];
    setSt({ raw: lv.raw || null, team: team.today ? team : null, errors, loading: false, ml, at: Date.now() });
  }, []);
  useEffect(() => {
    if (!enabled || st.loading) return;
    if (!st.at || (withMl && !st.ml)) load(withMl);
  }, [enabled, withMl, st.at, st.ml, st.loading, load]);
  const todayStr = st.team?.today || getWorkDate();
  const built = useMemo(() => (st.raw ? buildLevelsFromRaw(st.raw, { lines, todayStr }) : null), [st.raw, lines, todayStr]);
  return { ...st, built, todayStr, reload: () => load(withMl) };
}

function LoadState({ data }) {
  if (data.errors?.length) {
    return (
      <NoticeBar tone="bad" action={{ label: tr('โหลดใหม่'), onClick: data.reload }}>
        <b>{tr('โหลดข้อมูลไม่ครบ — ตัวเลขบนจอไม่ครบ')}</b> · {data.errors.join(' · ')}
      </NoticeBar>
    );
  }
  return null;
}

/* ═══ เครื่องจักร · แม่พิมพ์ · JIG — ใช้โครงเดียวกัน ═══════════════════════════════════════ */
export function TpmTeamBoard({ tabKey, data, inScope, match }) {
  const navigate = useNavigate();
  const t = teamTab(tabKey);
  const { built, team } = data;
  const mo = useMemo(() => (team?.mos && team?.machines ? moStats(team.mos, team.machines, data.todayStr) : null),
    [team, data.todayStr]);
  const all = useMemo(() => (built ? teamRows(built.items, t.cls, mo) : []), [built, t.cls, mo]);
  const rows = all.filter(r => inScope(r.lineName) && match(r.machineNo, r.machineName, r.lineName));
  const hidden = all.length - rows.length;
  const k = teamKpis(rows);
  const moNow = mo ? rows.reduce((s, r) => s + r.mo.now, 0) : null;
  const moPrev = mo ? rows.reduce((s, r) => s + r.mo.prev, 0) : null;
  const cls = mo?.byClass?.[t.cls];
  const regEquip = team?.machines ? team.machines.filter(m => ASSET_CLASSES.find(a => a.key === t.cls)?.kinds.includes(String(m.equipment_kind || '').toLowerCase())) : null;
  const sensorN = regEquip && team?.sensorIds ? regEquip.filter(m => team.sensorIds.has(m.id)).length : null;

  if (!built) return <div style={muted}>{data.loading ? tr('กำลังโหลด… (downtime 90 วัน · แผน PM · ใบซ่อม)') : tr('ยังไม่มีข้อมูล')}</div>;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      <LoadState data={data} />
      {cls?.now > 0 && cls.noFailureNow / cls.now >= 0.5 && (
        <NoticeBar tone="warn" action={{ label: tr('ไปหน้าใบแจ้งซ่อม →'), onClick: () => navigate('/mtn-repair') }}>
          <b>{tr('ใบซ่อมยังไม่ระบุ "อาการเสีย"')}</b> · {fmtN(cls.noFailureNow)} {tr('จาก')} {fmtN(cls.now)} {tr('ใบใน 30 วัน (ทั้งโรงงาน)')} — {tr('ระบบจะเรียนรู้การเสียได้ต้องมีรหัสอาการ')}
        </NoticeBar>
      )}
      {tabKey === 'die' && (
        <NoticeBar tone="info" action={{ label: tr('ยอดใช้งานแม่พิมพ์ →'), onClick: () => navigate('/pm?tab=forecast') }}>
          <b>{tr('แม่พิมพ์ซ่อมตามยอดใช้งาน (shot)')}</b> — {tr('ตัวนับ shot ต่อชุดอยู่ที่แท็บล่วงหน้าของ PM · แท็บนี้ดูการหยุดจริงจาก downtime + ใบซ่อม')}
        </NoticeBar>
      )}
      {tabKey === 'jig' && (
        <NoticeBar tone="info" action={{ label: tr('การเชื่อมต่อ Node-RED →'), onClick: () => navigate('/integrations') }}>
          <b>{tr('จิ๊กที่มีข้อมูลจากเครื่อง (Node-RED)')} {sensorN == null ? '—' : `${fmtN(sensorN)} / ${fmtN(regEquip.length)}`}</b> — {tr('ต่อแล้วจะเห็นเวลาหยุดจริงจากเครื่อง ไม่ต้องรอคนลง downtime')}
        </NoticeBar>
      )}
      <div style={kpiRow}>
        <KpiTile hero label={tr('แย่ลง / เริ่มเสียใหม่')} value={k.worse} unit={tr(t.noun)}
          note={`${tr('อัตราหยุดต่อชั่วโมงเดิน ≥')} ${THRESH.worseRatio} ${tr('เท่าของ')} ${WINDOW.baseDays} ${tr('วันก่อน')}`} tone={k.worse ? 'warn' : undefined} />
        <KpiTile label={tr('ใบซ่อม 30 วัน')} value={moNow} unit={tr('ใบ')}
          note={moPrev == null ? tr('อ่านใบซ่อมไม่ได้') : `${tr('30 วันก่อน')} ${fmtN(moPrev)} ${tr('ใบ')}${cls?.unmatchedNow ? ` · ${tr('ไม่ผูกทะเบียน')} ${fmtN(cls.unmatchedNow)}` : ''}`} />
        <KpiTile label={tr('MTBF (มัธยฐาน)')} value={k.mtbfMed == null ? null : fmtDur(k.mtbfMed)}
          note={tr('เวลาเดินเครื่องระหว่างหยุด · เฉพาะตัวที่หยุด ≥ 2 ครั้ง')} />
        <KpiTile label={tr('MTTR (มัธยฐาน)')} value={k.mttrMed == null ? null : fmtDur(k.mttrMed)}
          note={tr('นับจาก downtime = รวมเวลารอช่าง')} />
        <KpiTile label={tr('PM เลยกำหนด')} value={k.pmOverdue} unit={tr(t.noun)}
          note={`${tr('หยุดบ่อยแต่ไม่มีรอบ PM')} ${fmtN(k.failingNoPlan)}`} tone={k.pmOverdue ? 'warn' : undefined} />
      </div>
      <div style={panel}>
        <PanelHead title={`${tr(t.label.split(' · ')[0])}${tr('ที่ควรดูก่อน')}`}
          cap={tr('เรียงตาม "แย่ลงเร็วที่สุด" ไม่ใช่ "เสียบ่อยที่สุด" — ตัวที่เสียบ่อยประจำ ทีมรู้อยู่แล้ว · ตัวเลขชุดเดียวกับ PM › 3 ระดับ PM')} />
        <Table head={[tr('อุปกรณ์'), tr('ไลน์'), { t: tr('หยุด 30 วัน'), r: 1 }, { t: tr('ใบซ่อม 30 วัน'), r: 1 }, { t: tr('30 วันก่อน'), r: 1 },
          tr('แนวโน้ม'), { t: 'MTBF', r: 1 }, { t: 'MTTR', r: 1 }, tr('PM'), tr('คะแนนเสี่ยง (ML)')]}>
          {rows.slice(0, LIMIT).map(r => {
            const tr0 = TREND_TONE[r.pd.trend] || TREND_TONE.nodata;
            const pm = PM_TONE[r.pv.status] || PM_TONE.none;
            return (
              <tr key={r.key}>
                <td style={td}><b>{r.machineNo}</b>{!r.inMaster && <span style={{ ...muted, marginLeft: 6 }}>{tr('ไม่อยู่ในทะเบียน')}</span>}
                  {r.machineName && <div style={muted}>{r.machineName}</div>}</td>
                <td style={td}>{r.lineName || '—'}</td>
                <td style={num}><b>{fmtN(r.pd.stopsR)}</b></td>
                <td style={num}>{mo ? fmtN(r.mo.now) : '—'}</td>
                <td style={num}>{mo ? fmtN(r.mo.prev) : '—'}</td>
                <td style={td}><Chip tone={tr0.tone}>{tr(tr0.label)}{r.pd.ratio != null && (r.pd.trend === 'worse' || r.pd.trend === 'better') ? ` ×${fmtN(r.pd.ratio, 1)}` : ''}</Chip></td>
                <td style={num}>{r.pd.stopsR >= 2 && r.pd.mtbfMin != null ? fmtDur(r.pd.mtbfMin) : '—'}</td>
                <td style={num}>{r.pd.mttrMin != null ? fmtDur(r.pd.mttrMin) : '—'}</td>
                <td style={td}><Chip tone={pm.tone}>{tr(pm.label)}</Chip>{r.pv.dueYmd && <span style={{ ...muted, marginLeft: 6 }}>{fmtYmd(r.pv.dueYmd)}</span>}</td>
                <td style={td}><MlPending /></td>
              </tr>
            );
          })}
        </Table>
        {!rows.length && <div style={{ padding: 12, ...muted }}>{all.length ? tr('ไม่มีรายการในขอบเขต/คำค้นที่เลือก') : tr('ไม่มีอุปกรณ์ชนิดนี้ที่มีแผน PM หรือมีการหยุดใน 90 วัน')}</div>}
        <div style={{ ...muted, marginTop: 8 }}>
          {tr('แสดง')} {fmtN(Math.min(rows.length, LIMIT))} / {fmtN(rows.length)}
          {hidden > 0 ? ` · ${tr('ซ่อน')} ${fmtN(hidden)} ${tr('รายการที่อยู่นอกขอบเขต/คำค้น')}` : ''}
          {' · '}{tr('อุปกรณ์ที่ไม่มีแผน PM และไม่หยุดเลย 90 วัน ไม่ขึ้นรายการ')}
          {' · '}<Link to="/pm?tab=levels">{tr('ดูคำแนะนำรายเครื่องที่ PM › 3 ระดับ PM')}</Link>
        </div>
      </div>
    </div>
  );
}

/* ═══ สภาพเครื่องหน้างาน — มุมฝ่ายผลิต ═══════════════════════════════════════════════════ */
export function TpmCondBoard({ data, inScope, match, scoped }) {
  const { built, team } = data;
  const pvByKey = useMemo(() => (built ? new Map(built.items.map(i => [i.key, i.pv])) : null), [built]);
  const res = useMemo(() => {
    if (!team?.machines) return null;
    const ms = team.machines.filter(m => ASSET_CLASSES[0].kinds.includes(String(m.equipment_kind || 'machine').toLowerCase()));
    return condRows({ machines: ms, openMos: team.openMos || [], amToday: team.amToday, amMachines: team.amMachines, pvByKey });
  }, [team, pvByKey]);
  if (!res) return <div style={muted}>{data.loading ? tr('กำลังโหลด…') : tr('อ่านทะเบียนเครื่องไม่ได้')}</div>;
  const rows = res.rows.filter(r => inScope(r.m.line_name) && match(r.m.machine_no, r.m.machine_name, r.m.line_name));
  const hidden = res.rows.length - rows.length;
  const k = condKpis(rows);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      <LoadState data={data} />
      {!scoped && <NoticeBar tone="info">{tr('กำลังดูทั้งโรงงาน — เลือกไลน์ที่ช่องด้านบน เพื่อดูเฉพาะเครื่องในไลน์ของคุณ')}</NoticeBar>}
      {team.openMos == null && <NoticeBar tone="bad">{tr('อ่านใบซ่อมที่ยังไม่ปิดไม่ได้ — สภาพเครื่องที่ช่างยังไม่ประกาศ อาจขึ้น "ใช้ได้" ทั้งที่มีใบซ่อมค้าง')}</NoticeBar>}
      <div style={kpiRow}>
        <KpiTile hero label={tr('เครื่องพร้อมเดิน')} value={`${fmtN(k.ready)} / ${fmtN(k.total)}`}
          note={`${tr('ใช้ได้ชั่วคราว')} ${fmtN(k.temp)} · ${tr('ใช้ไม่ได้')} ${fmtN(k.down)}`} tone={k.down ? 'bad' : k.temp ? 'warn' : undefined} />
        <KpiTile label={tr('AM วันนี้ ตรวจแล้ว')} value={k.amDue == null ? null : `${fmtN(k.amDone)} / ${fmtN(k.amDue)}`}
          note={k.amDue == null ? tr('อ่านผลตรวจ AM ไม่ได้') : tr('เฉพาะเครื่องที่มีจุดตรวจ AM')} tone={k.amDue && k.amDone < k.amDue ? 'warn' : undefined} />
        <KpiTile label={tr('AM พบผิดปกติ วันนี้')} value={k.amNg} unit={tr('จุด')} tone={k.amNg ? 'bad' : undefined} />
        <KpiTile label={tr('ใบซ่อมที่ยังซ่อมไม่เสร็จ')} value={team.openMos == null ? null : k.fixing} unit={tr('ใบ')}
          note={res.unmatchedMo ? `${tr('ไม่ผูกทะเบียนเครื่อง')} ${fmtN(res.unmatchedMo)} ${tr('ใบ (ทั้งโรงงาน)')}` : undefined} />
        <KpiTile label={tr('PM เลยกำหนด / ภายใน 7 วัน')} value={k.pmSoon} unit={tr('เครื่อง')}
          note={k.pmSoon == null ? tr('อ่านแผน PM ไม่ได้') : tr('อาจต้องหยุดเครื่อง — วางแผนผลิตเผื่อ')} />
      </div>
      <div style={panel}>
        <PanelHead title={tr('เครื่องในขอบเขตที่เลือก')}
          cap={tr('มุมมองฝ่ายผลิต: ไม่โชว์ MTBF/MTTR (เป็นเรื่องของช่าง) — บอกแค่ เครื่องพร้อมเดินไหม และต้องทำอะไร')} />
        <Table head={[tr('เครื่อง'), tr('ไลน์'), tr('สภาพ'), tr('AM วันนี้'), tr('ใบซ่อมที่ยังซ่อมไม่เสร็จ'), tr('PM ถัดไป'), '']} minWidth={820}>
          {rows.slice(0, LIMIT).map(r => {
            const um = usabilityMeta(r.u.state);
            const uTone = r.u.state === 'down' ? 'bad' : r.u.state === 'temp' ? 'warn' : 'good';
            const am = AM_TODAY[r.am];
            const pm = r.pv ? (PM_TONE[r.pv.status] || PM_TONE.none) : null;
            return (
              <tr key={r.m.id}>
                <td style={td}><b>{r.m.machine_no}</b>{r.m.machine_name && <div style={muted}>{r.m.machine_name}</div>}</td>
                <td style={td}>{r.m.line_name || '—'}</td>
                <td style={td}><Chip tone={uTone} title={r.u.text}>{tr(um.short)}</Chip>
                  {r.u.source === 'mo' && <div style={muted}>{tr('เดาจากใบซ่อม — ช่างยังไม่ประกาศ')}</div>}
                  {r.u.source === 'declared' && r.u.note && <div style={muted}>{r.u.note}</div>}</td>
                <td style={td}><Chip tone={am.tone}>{tr(am.label)}{r.amNg ? ` ${r.amNg}` : ''}</Chip></td>
                <td style={td}>{r.fixing ? <>{fmtN(r.fixing)} {tr('ใบ')}<div style={muted}>{tr('แจ้งเมื่อ')} {fmtDateTime(r.oldestFixAt)}</div></> : <span style={muted}>—</span>}</td>
                <td style={td}>{pm ? <><Chip tone={pm.tone}>{tr(pm.label)}</Chip>{r.pv?.dueYmd && <span style={{ ...muted, marginLeft: 6 }}>{fmtYmd(r.pv.dueYmd)}</span>}</> : <span style={muted}>{tr('ไม่มีแผน PM')}</span>}</td>
                <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {(r.am === 'todo' || r.am === 'ng') && <Link className="pg-btn sm" style={{ textDecoration: 'none' }} to="/pm?tab=check">{tr(r.am === 'ng' ? 'ดูผลตรวจ' : 'ไปตรวจ AM')}</Link>}
                  {r.fixing > 0 && <Link className="pg-btn sm" style={{ textDecoration: 'none', marginLeft: 6 }} to="/mtn-repair">{tr('ดูใบซ่อม')}</Link>}
                </td>
              </tr>
            );
          })}
        </Table>
        {!rows.length && <div style={{ padding: 12, ...muted }}>{tr('ไม่มีเครื่องในขอบเขต/คำค้นที่เลือก')}</div>}
        <div style={{ ...muted, marginTop: 8 }}>
          {tr('แสดง')} {fmtN(Math.min(rows.length, LIMIT))} / {fmtN(rows.length)}{hidden > 0 ? ` · ${tr('ซ่อน')} ${fmtN(hidden)} ${tr('เครื่องที่อยู่นอกขอบเขต/คำค้น')}` : ''}
          {' · '}{tr('เรียง: ใช้ไม่ได้ → ใช้ได้ชั่วคราว → AM พบผิดปกติ → ยังไม่ตรวจ')}
        </div>
      </div>
    </div>
  );
}

/* ═══ ความพร้อม ML ═══════════════════════════════════════════════════════════════════ */
const CLASS_ROWS = [
  { key: 'machine', label: 'เครื่องจักร · MTN' },
  { key: 'jig', label: 'JIG · JIG MTN' },
  { key: 'die', label: 'แม่พิมพ์ · Die MTN' },
  { key: 'other', label: 'ทะเบียนยังไม่ระบุชนิด' },
  { key: 'unlinked', label: 'ใบซ่อมไม่ผูกทะเบียน' },
];

function fmtRuleVal(r) {
  if (r.value == null) return '—';
  if (r.unit === 'pct') return fmtPct(r.value);
  if (r.unit === 'month') return `${fmtN(r.value, 1)} ${tr('เดือน')}`;
  return `${fmtN(r.value)} ${tr('เครื่อง')}`;
}
function fmtRuleNeed(r) {
  if (r.unit === 'pct') return `≥ ${fmtPct(r.need)}`;
  if (r.unit === 'month') return `≥ ${fmtN(r.need)} ${tr('เดือน')}`;
  return `≥ ${fmtN(r.need)} ${tr('เครื่อง')}`;
}

export function TpmMlBoard({ data }) {
  const { built, team, raw } = data;
  const stats = useMemo(() => mlStats({
    allMos: team?.allMos ?? null, machines: team?.machines ?? null, sensorIds: team?.sensorIds ?? null,
    downtimes: raw?.downtimes ?? null, preventive: built?.summary?.preventive ?? null, todayStr: data.todayStr,
  }), [team, raw, built, data.todayStr]);
  const ready = useMemo(() => mlReadiness(stats), [stats]);
  const byTeam = useMemo(() => (team?.allMos && team?.machines ? mlByTeam(team.allMos, team.machines, team.sensorIds) : null), [team]);
  if (!team?.allMos && data.loading) return <div style={muted}>{tr('กำลังโหลดใบซ่อมทั้งหมด…')}</div>;
  const failing = ready.rules.filter(r => r.pass === false);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      <LoadState data={data} />
      <NoticeBar tone={failing.length ? 'bad' : ready.known < ready.rules.length ? 'warn' : 'ok'}>
        {failing.length
          ? <><b>{tr('ยังเปิดคะแนนเสี่ยง (ML) ไม่ได้')}</b> · {tr('ผ่าน')} {ready.passed} / {ready.rules.length} {tr('เงื่อนไข')} — {tr('ที่ขวางอยู่')}: {failing.map(r => tr(r.label)).join(' · ')}</>
          : <><b>{tr('ข้อมูลผ่านเงื่อนไขที่วัดได้')}</b> · {ready.passed} / {ready.rules.length}{ready.known < ready.rules.length ? ` — ${tr('วัดไม่ได้')} ${ready.rules.length - ready.known} ${tr('ข้อ')}` : ''}</>}
      </NoticeBar>
      <div style={panel}>
        <PanelHead title={`${tr('ข้อมูลพร้อมแค่ไหน (ข้อมูลจริง ณ')} ${fmtYmd(data.todayStr)})`}
          cap={tr('แต่ละช่อง = เงื่อนไขที่ ML ต้องมี · เกณฑ์ผ่านเขียนใต้แถบ · เทา = วัดไม่ได้ (ไม่ใช่ 0)')} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10, alignContent: 'start' }}>
          {ready.rules.map(r => {
            const tone = r.pass == null ? 'none' : r.pass ? 'good' : 'bad';
            return (
              <div key={r.key} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '10px 12px', background: 'var(--bg2-surf)' }}>
                <div style={{ fontSize: 12.5, color: 'var(--text2)', fontWeight: 700 }}>{tr(r.label)}</div>
                <div style={{ height: 6, background: 'var(--bg3)', borderRadius: 'var(--r-xs)', margin: '8px 0 6px', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.round((r.ratio ?? 0) * 100)}%`, height: '100%', background: toneVar(tone) }} />
                </div>
                <div style={{ fontSize: 13 }}><b style={{ color: r.pass == null ? 'var(--muted)' : 'var(--text)' }}>{fmtRuleVal(r)}</b>
                  <span style={muted}> · {tr('เกณฑ์')} {fmtRuleNeed(r)}</span></div>
                <div style={{ ...muted, marginTop: 4 }}>{tr(r.why)}</div>
              </div>
            );
          })}
        </div>
        {stats.moTotal != null && (
          <div style={{ ...muted, marginTop: 10 }}>
            {tr('ใบซ่อมทั้งหมด')} {fmtN(stats.moTotal)} {tr('ใบ')} · {tr('ผูกทะเบียน')} {fmtN(stats.moLinked)} · {tr('มีอาการเสีย')} {fmtN(stats.moFailure)}{stats.moUnknown ? <> ({tr('ระบุไม่ได้')} {fmtN(stats.moUnknown)} · {fmtPct(stats.moUnknown / ((stats.moFailure || 0) + stats.moUnknown))} {tr('ของที่กรอก')})</> : null} · {tr('มีสาเหตุ')} {fmtN(stats.moCause)}
            {stats.firstYmd ? ` · ${tr('ใบแรก')} ${fmtYmd(stats.firstYmd)}` : ''}
            {stats.dtTotal != null ? ` · downtime 90 ${tr('วัน')} ${fmtN(stats.dtTotal)} ${tr('ครั้ง')}` : ''}
          </div>
        )}
      </div>
      <div style={panel}>
        <PanelHead title={tr('แยกตามทีม')} cap={tr('ทีมไหนข้อมูลพร้อมก่อน เปิด ML ให้ทีมนั้นก่อน · แบ่งตามชนิดอุปกรณ์ในทะเบียน')} />
        {byTeam ? (
          <Table head={[tr('ทีม'), { t: tr('อุปกรณ์ในทะเบียน'), r: 1 }, { t: tr('ใบซ่อมทั้งหมด'), r: 1 }, { t: tr('มีอาการเสีย'), r: 1 },
            { t: tr('มีสาเหตุ'), r: 1 }, { t: tr('เครื่องที่มีใบ ≥ 20'), r: 1 }, { t: tr('มีข้อมูลจากเครื่อง'), r: 1 }]} minWidth={760}>
            {CLASS_ROWS.filter(c => byTeam[c.key]).map(c => {
              const x = byTeam[c.key];
              return (
                <tr key={c.key}>
                  <td style={td}>{tr(c.label)}</td>
                  <td style={num}>{c.key === 'unlinked' ? '—' : fmtN(x.equip)}</td>
                  <td style={num}>{fmtN(x.mo)}</td>
                  <td style={{ ...num, color: x.mo && x.failure / x.mo < 0.8 ? 'var(--red)' : undefined, fontWeight: 700 }}>{fmtN(x.failure)}{x.mo ? <span style={muted}> ({fmtPct(x.failure / x.mo)})</span> : ''}</td>
                  <td style={num}>{fmtN(x.cause)}{x.mo ? <span style={muted}> ({fmtPct(x.cause / x.mo)})</span> : ''}</td>
                  <td style={num}>{c.key === 'unlinked' ? '—' : fmtN(x.enough)}</td>
                  <td style={num}>{c.key === 'unlinked' || x.sensor == null ? '—' : fmtN(x.sensor)}</td>
                </tr>
              );
            })}
          </Table>
        ) : <div style={muted}>{tr('อ่านใบซ่อม/ทะเบียนไม่ได้ — แยกตามทีมไม่ได้')}</div>}
      </div>
    </div>
  );
}
