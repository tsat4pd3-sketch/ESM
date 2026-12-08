/* ══ 📊 Store Usage › Dashboard หน้าเดียว (07/12 · คำสั่ง user · loop smf01) ══
   user: "Dashboard คือแสดงข้อมูลสรุปผลหัวข้อหลัก ที่สามารถกดเลือกหน่วยงานย่อยที่ต้องการ · สถานะเบิก-จ่าย · toplist สินค้า มาก น้อย แพง ถูก
          · Max Min sort Over … จำนวนครั้งที่เกิด ต่อเดือน ต่อปี · History ประวัติการใช้งานก็ต้องไปอยู่ Dashboard · จัดกลุ่มให้สอดคล้อง อย่ากระจายหลายหน้า"
   ลำดับบนจอ (บน → ล่าง): ① สรุปหัวข้อหลัก ② สถานะเบิก-จ่าย ③ Top list ④ MAX/MIN ย้อนหลัง (ครั้งต่อเดือน/ปี) ⑤ หน่วยงาน (กดเลือก) ⑥ ประวัติ
   · หน่วยงาน = Cost Center (ว่าง = ทั้งโรงงาน) — กดแถวในตารางหน่วยงาน = เลือก CC นั้นทั้งหน้า (ไม่เด้งไปหน้าอื่น)
   · ย้อนหลังจาก `su_monthly` (ใช้ + คงเหลือปลายเดือน ราย CC × รายการ) · สถานะรายเดือน = `stockStatus()` สูตรเดียวกับไฟล์สโตร์
     🔴 ระบบยังไม่เก็บ MAX/MIN ย้อนหลัง ⇒ เทียบกับ MAX/MIN ปัจจุบัน (เขียนบอกบนจอ)
   · อ่านอย่างเดียว */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import KpiTile from '../../components/KpiTile';
import NoticeBar from '../../components/NoticeBar';
import StdBarChart from '../../components/StdBarChart';
import { fetchAllPages } from '../../utils/fetchByIds';
import { lineValue, stockStatus } from '../../utils/storeUsage';
import { toneDim, toneVar } from '../../utils/statusTone';
import { monthsShort } from '../../utils/dateFormat';
import { getWorkDate } from '../../utils/workDate';
import { dateLocale, tr } from '../../utils/i18n';
import { DocHistory, TxnHistory } from './history';

const ST = {
  over: { label: 'เกิน MAX', tone: 'warn' }, short: { label: 'หมด', tone: 'bad' }, risk: { label: 'ต่ำกว่า MIN', tone: 'bad' },
  wait_pr: { label: 'ถึง MIN รอ PR', tone: 'warn' }, normal: { label: 'ปกติ', tone: 'good' },
};
const DOC = { draft: ['ร่าง', 'none'], in_review: ['รอเซ็น', 'warn'], approved: ['อนุมัติแล้ว รอจ่าย', 'warn'], issued: ['จ่ายของแล้ว', 'good'], rejected: ['ตีกลับ', 'bad'] };
const card = { border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)', padding: 14 };
const head = { fontSize: 14, fontWeight: 800, color: 'var(--text)' };
const th = { textAlign: 'left', padding: '7px 8px', fontSize: 12, color: 'var(--muted)', fontWeight: 800, borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };
const td = { padding: '6px 8px', fontSize: 13, borderBottom: '1px solid var(--border)', verticalAlign: 'middle' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const sel = { width: 'auto', padding: '5px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };
const fmt = (n, d = 2) => (n == null || n === '' || !Number.isFinite(Number(n)) ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d }));
const fmtTs = (ts) => (ts ? new Date(ts).toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' }) : '—');
const Chip = ({ tone, children }) => <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-md)', background: toneDim(tone), color: toneVar(tone), whiteSpace: 'nowrap' }}>{children}</span>;
const Sec = ({ title, right, children }) => (
  <div style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10, alignContent: 'start', minWidth: 0 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><span style={head}>{title}</span><span style={{ flex: 1 }} />{right}</div>
    {children}
  </div>
);
const TOPS = [
  { key: 'most', title: 'ใช้มากสุด', note: 'มูลค่าที่ใช้' }, { key: 'least', title: 'ใช้น้อยสุด', note: 'มูลค่าที่ใช้ (ที่มีการใช้)' },
  { key: 'dear', title: 'แพงสุด', note: 'ราคาต่อหน่วย' }, { key: 'cheap', title: 'ถูกสุด', note: 'ราคาต่อหน่วย' },
];
const SORTS = ['over', 'short', 'risk'];

/** @param {{ cc:string, setCc:(c:string)=>void, tick:number, q:string }} p */
export default function StoreDashboard({ cc, setCc, tick, q }) {
  const today = getWorkDate();
  const [year, setYear] = useState(today.slice(0, 4));
  const [mon, setMon] = useState('');            // '' = ทั้งปี · '01'..'12'
  const [items, setItems] = useState({ rows: null, err: '' });
  const [hist, setHist] = useState({ key: '', rows: [], err: '' });
  const [docs, setDocs] = useState({ key: '', req: [], bk: [], err: '' });
  const [sortBy, setSortBy] = useState('over');
  const [histTab, setHistTab] = useState('txns');

  useEffect(() => {
    let alive = true;
    fetchAllPages(() => supabase.from('su_cc_items').select('id, cost_center, item_id, dept_label, on_hand, max_qty, min_qty, su_items(mat_no, name, uom, unit_price)'))
      .then(r => { if (alive) setItems({ rows: r.error ? [] : r.rows, err: r.error ? String(r.error) : '' }); });
    return () => { alive = false; };
  }, [tick]);
  const hKey = `${year}|${cc}|${tick}`;
  useEffect(() => {
    let alive = true;
    fetchAllPages(() => {
      let x = supabase.from('su_monthly').select('cost_center, item_id, month, used, closing').gte('month', `${year}-01`).lte('month', `${year}-12`);
      if (cc) x = x.eq('cost_center', cc);
      return x;
    }, { orderBy: ['cost_center', 'item_id', 'month'] })   // 🔴 08/12 su_monthly ไม่มีคอลัมน์ id (PK = cost_center+item_id+month) — ค่าเริ่มต้น orderBy 'id' ล้ม
      .then(r => { if (alive) setHist({ key: hKey, rows: r.error ? [] : r.rows, err: r.error ? String(r.error) : '' }); });
    return () => { alive = false; };
  }, [year, cc, tick, hKey]);
  useEffect(() => {
    let alive = true;
    (async () => {
      let rq = supabase.from('su_requests').select('id, cost_center, status, reason, created_by_name, created_at').gte('created_at', `${year}-01-01T00:00:00+07:00`).order('created_at', { ascending: false }).limit(500);
      let bq = supabase.from('su_bookings').select('id, cost_center, month, status, created_by_name, updated_at').gte('month', `${year}-01`).lte('month', `${year}-12`).limit(1000);
      if (cc) { rq = rq.eq('cost_center', cc); bq = bq.eq('cost_center', cc); }
      const [r, b] = await Promise.all([rq, bq]);
      if (alive) setDocs({ key: hKey, req: r.data || [], bk: b.data || [], err: (r.error || b.error)?.message || '' });
    })();
    return () => { alive = false; };
  }, [year, cc, tick, hKey]);

  const all = useMemo(() => (items.rows || []).map(r => ({ ...r, it: r.su_items || {}, st: stockStatus({ onHand: r.on_hand, max: r.max_qty, min: r.min_qty }) })), [items.rows]);
  const scope = useMemo(() => (cc ? all.filter(r => r.cost_center === cc) : all), [all, cc]);
  const pairOf = useMemo(() => new Map(all.map(r => [`${r.cost_center}|${r.item_id}`, r])), [all]);
  const itemOf = useMemo(() => { const m = new Map(); for (const r of all) if (!m.has(r.item_id)) m.set(r.item_id, r.it); return m; }, [all]);
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`), [year]);
  const inPeriod = (m) => (mon ? m === `${year}-${mon}` : true);
  const loadingItems = items.rows === null;
  const loadingHist = hist.key !== hKey;

  // ① สรุปหัวข้อหลัก (ตอนนี้)
  const kpi = useMemo(() => {
    const c = { short: 0, risk: 0, over: 0, value: 0, noPrice: 0 };
    for (const r of scope) {
      if (r.st && c[r.st] != null) c[r.st] += 1;
      if (r.it.unit_price == null) c.noPrice += 1; else c.value += r.it.unit_price * (Number(r.on_hand) || 0);
    }
    return c;
  }, [scope]);
  const usedVal = useMemo(() => hist.rows.filter(h => inPeriod(h.month)).reduce((t, h) => t + (lineValue(Number(h.used) || 0, itemOf.get(h.item_id)?.unit_price) || 0), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hist.rows, itemOf, year, mon]);

  // ③ Top list (ในช่วงที่เลือก)
  const tops = useMemo(() => {
    const used = new Map();
    for (const h of hist.rows) if (inPeriod(h.month)) used.set(h.item_id, (used.get(h.item_id) || 0) + (Number(h.used) || 0));
    const usedRows = [...used].filter(([, u]) => u > 0).map(([id, u]) => { const it = itemOf.get(id) || {}; return { id, it, qty: u, val: lineValue(u, it.unit_price) }; });
    const byVal = usedRows.filter(x => x.val != null).sort((a, b) => b.val - a.val);
    const priced = [...new Map(scope.filter(r => Number(r.it.unit_price) > 0).map(r => [r.item_id, { id: r.item_id, it: r.it }])).values()].sort((a, b) => b.it.unit_price - a.it.unit_price);
    return { most: byVal.slice(0, 10), least: byVal.slice(-10).reverse(), dear: priced.slice(0, 10), cheap: priced.slice(-10).reverse() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist.rows, itemOf, scope, year, mon]);

  // ④ MAX/MIN ย้อนหลัง: สถานะปลายเดือนของแต่ละ CC × รายการ (เทียบ MAX/MIN ปัจจุบัน)
  const mm = useMemo(() => {
    const pairs = new Map(), perMonth = Object.fromEntries(months.map(m => [m, { over: 0, short: 0, risk: 0 }]));
    for (const h of hist.rows) {
      const p = pairOf.get(`${h.cost_center}|${h.item_id}`);
      if (!p) continue;
      const st = stockStatus({ onHand: h.closing, max: p.max_qty, min: p.min_qty });
      const k = `${h.cost_center}|${h.item_id}`;
      const a = pairs.get(k) || { k, p, by: {}, over: 0, short: 0, risk: 0, n: 0 };
      a.by[h.month] = st; a.n += 1;
      if (st === 'over' || st === 'short' || st === 'risk') { a[st] += inPeriod(h.month) ? 1 : 0; if (perMonth[h.month]) perMonth[h.month][st] += 1; }
      pairs.set(k, a);
    }
    return { rows: [...pairs.values()].filter(a => a[sortBy] > 0).sort((a, b) => b[sortBy] - a[sortBy] || String(a.p.it.name).localeCompare(String(b.p.it.name), 'th')), perMonth };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist.rows, pairOf, months, sortBy, year, mon]);
  const qs = q.trim().toLowerCase();
  const mmHit = qs ? mm.rows.filter(a => `${a.p.it.name} ${a.p.it.mat_no} ${a.p.cost_center}`.toLowerCase().includes(qs)) : mm.rows;
  const mmShown = mmHit.slice(0, 50);

  // ⑤ หน่วยงาน
  const byCc = useMemo(() => {
    const m = {};
    for (const r of all) {
      const a = m[r.cost_center] || (m[r.cost_center] = { cc: r.cost_center, dept: r.dept_label || '', items: 0, st: {}, value: 0 });
      a.items += 1; if (r.st) a.st[r.st] = (a.st[r.st] || 0) + 1;
      if (r.it.unit_price != null) a.value += r.it.unit_price * (Number(r.on_hand) || 0);
    }
    return Object.values(m).sort((x, y) => ((y.st.short || 0) + (y.st.risk || 0)) - ((x.st.short || 0) + (x.st.risk || 0)) || String(x.cc).localeCompare(String(y.cc)));
  }, [all]);
  const ccName = byCc.find(a => a.cc === cc)?.dept || '';

  const cnt = (list, s) => list.filter(r => r.status === s).length;
  const years = useMemo(() => { const y = Number(today.slice(0, 4)); return [y, y - 1, y - 2].map(String); }, [today]);
  const histMonth = mon ? `${year}-${mon}` : (year === today.slice(0, 4) ? today.slice(0, 7) : `${year}-12`);
  const mShort = monthsShort();

  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {/* แถบช่วงเวลา + หน่วยงานที่เลือก */}
      <div style={{ ...card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 14px' }}>
        {/* 08/12 user ตัดแถบเลือก CC (ซ้ำกับ 🔍 หัวเพจ) — เลือกหน่วย = กดแถวในตาราง Cost Center ด้านล่าง · ✕ = กลับทั้งโรงงาน */}
        <b style={{ fontSize: 14 }}>{cc ? `CC ${cc}${ccName ? ` · ${ccName}` : ''}` : tr('ทั้งโรงงาน')}</b>
        {cc ? <button type="button" className="pg-btn" style={{ height: 28 }} onClick={() => setCc('')}>✕ {tr('ดูทั้งโรงงาน')}</button>
          : <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('เลือกหน่วย = กดแถวในตาราง Cost Center ด้านล่าง · 🔍 ค้นหาบนหัวเพจ')}</span>}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ช่วง')}</span>
        <select style={sel} value={year} onChange={e => setYear(e.target.value)} aria-label={tr('ปี')}>{years.map(y => <option key={y} value={y}>{y}</option>)}</select>
        <select style={sel} value={mon} onChange={e => setMon(e.target.value)} aria-label={tr('เดือน')}>
          <option value="">{tr('ทั้งปี')}</option>
          {mShort.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
        </select>
      </div>
      {items.err && <NoticeBar tone="bad" style={{ marginBottom: 0 }}>{tr('โหลดสต็อกไม่สำเร็จ:')} {items.err}</NoticeBar>}
      {hist.err && <NoticeBar tone="bad" style={{ marginBottom: 0 }}>{tr('โหลดยอดรายเดือนไม่สำเร็จ:')} {hist.err}</NoticeBar>}

      {/* ① สรุปหัวข้อหลัก */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
        <KpiTile label={tr('รายการในสต็อก')} value={loadingItems ? null : fmt(scope.length, 0)} unit={tr('รายการ')} note={cc ? `CC ${cc}` : `${byCc.length} CC`} />
        <KpiTile label={tr('หมด')} value={loadingItems ? null : kpi.short} unit={tr('รายการ')} note={tr('คงเหลือ = 0')} tone={kpi.short ? 'bad' : undefined} onClick={() => setSortBy('short')} title={tr('ดูย้อนหลังด้านล่าง')} />
        <KpiTile label={tr('ต่ำกว่า MIN')} value={loadingItems ? null : kpi.risk} unit={tr('รายการ')} note={tr('ควรเบิก/จอง')} tone={kpi.risk ? 'bad' : undefined} onClick={() => setSortBy('risk')} title={tr('ดูย้อนหลังด้านล่าง')} />
        <KpiTile label={tr('เกิน MAX')} value={loadingItems ? null : kpi.over} unit={tr('รายการ')} note={tr('ของล้นแผนก')} tone={kpi.over ? 'warn' : undefined} onClick={() => setSortBy('over')} title={tr('ดูย้อนหลังด้านล่าง')} />
        <KpiTile label={tr('มูลค่าคงเหลือ')} value={loadingItems ? null : fmt(kpi.value, 0)} unit={tr('บาท')} note={kpi.noPrice ? `${fmt(kpi.noPrice, 0)} ${tr('รายการไม่มีราคา')}` : ' '} />
        <KpiTile label={mon ? tr('ใช้ไปเดือนนี้') : tr('ใช้ไปทั้งปี')} value={loadingHist ? null : fmt(usedVal, 0)} unit={tr('บาท')} note={mon ? `${mShort[Number(mon) - 1]} ${year}` : year} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 520px), 1fr))', gap: 12, alignItems: 'start' }}>
        {/* ② สถานะเบิก-จ่าย */}
        <Sec title={`${tr('สถานะเบิก-จ่าย')} · ${year}`}>
          {docs.err && <span style={{ fontSize: 12, color: toneVar('bad') }}>{tr('โหลดใบไม่สำเร็จ:')} {docs.err}</span>}
          {[['ใบขอเบิก', docs.req], ['ใบจองรายเดือน', docs.bk]].map(([l, list]) => (
            <div key={l} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ width: 110, fontSize: 13, fontWeight: 700 }}>{tr(l)} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>{docs.key === hKey ? list.length : '…'}</span></span>
              {Object.entries(DOC).map(([s, [lab, tone]]) => <Chip key={s} tone={cnt(list, s) ? tone : 'none'}>{tr(lab)} {docs.key === hKey ? cnt(list, s) : '…'}</Chip>)}
            </div>
          ))}
          {docs.req.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>{tr('ขอเมื่อ')}</th><th style={th}>CC</th><th style={th}>{tr('ผู้ขอ')}</th><th style={th}>{tr('สถานะ')}</th></tr></thead>
              <tbody>{docs.req.slice(0, 6).map(r => (
                <tr key={r.id}><td style={td}>{fmtTs(r.created_at)}</td><td style={td}>{r.cost_center}</td><td style={td}>{r.created_by_name || '—'}</td>
                  <td style={td}><Chip tone={DOC[r.status]?.[1] || 'none'}>{tr(DOC[r.status]?.[0] || r.status)}</Chip></td></tr>))}</tbody>
            </table>
          )}
          {docs.key === hKey && !docs.req.length && !docs.bk.length && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ยังไม่มีใบในปีนี้')}</span>}
        </Sec>

        {/* ③ Top list */}
        <Sec title={`Top 10 · ${mon ? `${mShort[Number(mon) - 1]} ${year}` : year}`}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 10, minWidth: 0 }}>
            {TOPS.map(t => {
              const list = tops[t.key];
              const price = t.key === 'dear' || t.key === 'cheap';
              return (
                <div key={t.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 3, alignContent: 'start', minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{tr(t.title)} <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>{tr(t.note)}</span></div>
                  {(price ? loadingItems : loadingHist) ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</span>
                    : !list.length ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ไม่มีข้อมูลในช่วงนี้')}</span>
                    : list.map((x, i) => (
                      <div key={x.id} style={{ display: 'flex', gap: 6, fontSize: 12.5, alignItems: 'baseline' }} title={`MAT ${x.it.mat_no}`}>
                        <span style={{ width: 16, color: 'var(--muted)', textAlign: 'right' }}>{i + 1}</span>
                        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.it.name || x.it.mat_no}</span>
                        <b style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', flexShrink: 0 }}>{price ? `${fmt(x.it.unit_price)} ฿` : `${fmt(x.val, 0)} ฿`}</b>
                      </div>
                    ))}
                </div>
              );
            })}
          </div>
        </Sec>
      </div>

      {/* ④ MAX/MIN ย้อนหลัง */}
      <Sec title={`${tr('MAX/MIN ย้อนหลัง — จำนวนครั้ง (เดือน) ที่เกิด')} · ${mon ? `${mShort[Number(mon) - 1]} ${year}` : year}`}
        right={<span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('เรียงตาม')}</span>
          {SORTS.map(s => <button key={s} type="button" className={`pg-btn${sortBy === s ? ' primary' : ''}`} style={{ height: 28 }} onClick={() => setSortBy(s)}>{tr(ST[s].label)}</button>)}
        </span>}>
        <StdBarChart title={`${tr(ST[sortBy].label)} · ${tr('จำนวนรายการต่อเดือน')} ${year}`} seriesLabel={tr('รายการ')} unit="" digits={0} height={180}
          color={toneVar(ST[sortBy].tone)} data={months.map((m, i) => ({ name: mShort[i], value: loadingHist ? null : (mm.perMonth[m]?.[sortBy] ?? 0) }))} />
        {loadingHist ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</span>
          : !mm.rows.length ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ไม่มีรายการที่')}{tr(ST[sortBy].label)}{tr('ในช่วงนี้')}</span>
          : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={th}>{tr('รายการ')}</th>{!cc && <th style={th}>CC</th>}
                  {SORTS.map(s => <th key={s} style={{ ...th, textAlign: 'right', color: s === sortBy ? 'var(--text)' : th.color }}>{tr(ST[s].label)} ({tr('ครั้ง')})</th>)}
                  <th style={th}>{tr('รายเดือน')} {year}</th>
                </tr></thead>
                <tbody>{mmShown.map(a => (
                  <tr key={a.k}>
                    <td style={td}><div style={{ fontWeight: 600 }}>{a.p.it.name || '—'}</div><div style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'var(--font-mono, monospace)' }}>MAT {a.p.it.mat_no}</div></td>
                    {!cc && <td style={td}><button type="button" style={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline' }} onClick={() => setCc(a.p.cost_center)}>{a.p.cost_center}</button></td>}
                    {SORTS.map(s => <td key={s} style={{ ...num, fontWeight: s === sortBy ? 800 : 400 }}>{a[s] || '—'}</td>)}
                    <td style={td}><div style={{ display: 'flex', gap: 2 }}>{months.map((m, i) => {
                      const st = a.by[m];
                      return <span key={m} title={`${mShort[i]} · ${st ? tr(ST[st].label) : tr('ไม่มีข้อมูล')}`}
                        style={{ width: 12, height: 12, borderRadius: 3, background: st ? toneVar(ST[st].tone) : 'var(--bg3)', opacity: st === 'normal' || st === 'wait_pr' ? 0.45 : 1 }} />;
                    })}</div></td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>
          {tr('สถานะรายเดือน = คงเหลือปลายเดือน เทียบ MAX/MIN ปัจจุบัน (ระบบยังไม่เก็บ MAX/MIN ย้อนหลัง)')} · {mm.rows.length > mmShown.length ? `${tr('แสดง')} ${mmShown.length} ${tr('จาก')} ${mm.rows.length} ${tr('รายการ — ใช้ 🔍 ค้นหา')}` : ''}
        </span>
      </Sec>

      {/* ⑤ หน่วยงาน — กดเลือก */}
      <Sec title={tr('หน่วยงาน (Cost Center) — กดแถวเพื่อดูเฉพาะหน่วยนั้น')}>
        {loadingItems ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</span> : (
          <div style={{ overflowX: 'auto', maxHeight: 420, overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>Cost Center</th><th style={{ ...th, textAlign: 'right' }}>{tr('รายการ')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('หมด')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('ต่ำกว่า MIN')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('เกิน MAX')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('มูลค่าคงเหลือ')}</th>
              </tr></thead>
              <tbody>{(qs ? byCc.filter(a => `${a.cc} ${a.dept}`.toLowerCase().includes(qs) || a.cc === cc) : byCc).map(a => (
                <tr key={a.cc} onClick={() => setCc(a.cc === cc ? '' : a.cc)} aria-selected={a.cc === cc}
                  style={{ cursor: 'pointer', background: a.cc === cc ? 'var(--accent-dim)' : undefined }}>
                  <td style={td}><div style={{ fontWeight: 600 }}>{a.cc}</div>{a.dept && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{a.dept}</div>}</td>
                  <td style={num}>{fmt(a.items, 0)}</td>
                  <td style={num}>{a.st.short ? <Chip tone="bad">{a.st.short}</Chip> : '—'}</td>
                  <td style={num}>{a.st.risk ? <Chip tone="bad">{a.st.risk}</Chip> : '—'}</td>
                  <td style={num}>{a.st.over ? <Chip tone="warn">{a.st.over}</Chip> : '—'}</td>
                  <td style={num}>{fmt(a.value, 0)}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </Sec>

      {/* ⑥ ประวัติ (เดิมแท็บ History) */}
      <Sec title={`${tr('ประวัติ')} · ${histMonth}`} right={<span style={{ display: 'inline-flex', gap: 6 }}>
        {[['txns', 'ความเคลื่อนไหว'], ['docs', 'ใบที่จบแล้ว']].map(([k, l]) => <button key={k} type="button" className={`pg-btn${histTab === k ? ' primary' : ''}`} style={{ height: 28 }} onClick={() => setHistTab(k)}>{tr(l)}</button>)}
      </span>}>
        {!mon && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ประวัติแสดงทีละเดือน — เลือกเดือนที่แถบช่วงด้านบน')}</span>}
        {histTab === 'txns' ? <TxnHistory cc={cc} month={histMonth} tick={tick} q={q} /> : <DocHistory cc={cc} month={histMonth} tick={tick} q={q} />}
      </Sec>
    </div>
  );
}
