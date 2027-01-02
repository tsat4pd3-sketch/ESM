import { useEffect, useMemo, useState } from 'react';
import SortTable from './SortTable';
import { useSearchParams } from 'react-router-dom';
import { supabaseDR } from '../supabaseClient';
import { fetchAllPages } from '../utils/fetchByIds';
import { openOnly } from '../utils/shipStatus';
import { useCustomersState } from '../utils/useCustomers';
import { makeGroupOf, groupList } from '../utils/customerGroups';
import { useNavSubItems, useDetailBarShown } from '../utils/navSubItems';
import { getWorkDate, addDaysStr } from '../utils/workDate';
import { dedupeForecastRows } from '../utils/demandSupply';
import { monthsShort } from '../utils/dateFormat';
import FilterBar from './FilterBar';
import KpiTile from './KpiTile';
import { allOf } from '../utils/filterLabels';
import { tr } from '../utils/i18n';

/* 📈 Dashboard Sale & Marketing รายกลุ่มลูกค้า (2026-12-09 · คำสั่ง user "Sale & Marketing: ตามกลุ่มลูกค้า")
   กลุ่ม = DR `customers.customer_group` (ถอดผ่าน `makeGroupOf` ที่เดียว) · ชี้กลุ่มไม่ได้ = "ไม่ระบุกลุ่ม" ห้ามหายจากยอดรวม
   ตัวเลข = ผลรวม qty ดิบ (Forecast รายเดือน 6 เดือนข้างหน้า + Order ที่ยังไม่ปิด) — ไม่คิดสูตรใหม่ */
const NONE = '__none';
const N_MONTHS = 6;
const WARN = { fontSize: 12, padding: '8px 10px', borderRadius: 8, background: 'var(--amber-dim)', color: 'var(--amber)' };
const DANGER = { ...WARN, background: 'var(--red-dim)', color: 'var(--red)' };
const fmt = (n) => (n == null ? '—' : Math.round(n).toLocaleString());

function monthKeys(today) {
  const [y, m] = today.split('-').map(Number);
  return Array.from({ length: N_MONTHS }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

export default function SalesGroupDashboard() {
  const [sp, setSp] = useSearchParams();
  const grp = sp.get('grp') || '';
  const { rows: customers, loadFail } = useCustomersState();
  const [data, setData] = useState(null);   // { fcs, orders, ships, err, truncated }
  const today = getWorkDate();
  const months = useMemo(() => monthKeys(today), [today]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const from = `${months[0]}-01`;
      const to = addDaysStr(`${months[N_MONTHS - 1]}-28`, 4);
      const [f, o, s] = await Promise.all([
        fetchAllPages(() => supabaseDR.from('customer_forecasts').select('id, customer, mat_no, source, qty, period_month')
          .gte('period_month', from).lte('period_month', to)),
        fetchAllPages(() => openOnly(supabaseDR.from('customer_shipping_orders').select('id, customer, qty, due_date, status'))),
        supabaseDR.from('ship_to_plants').select('code, customer_name'),
      ]);
      if (!alive) return;
      setData({
        fcs: dedupeForecastRows(f.rows),   // มีทั้ง 830 และแผนยาวของ 862/กรอกมือ = นับ 830 ชุดเดียว (สูตรกลางเดียวกับทุกจอ)
        orders: o.rows, ships: s.data || [],
        err: f.error || o.error || s.error?.message || null,
        truncated: f.truncated || o.truncated,
      });
    })();
    return () => { alive = false; };
  }, [months]);

  const groups = useMemo(() => groupList(customers), [customers]);
  const navItems = useMemo(() => groups.length ? groups.map(g => ({ key: g, label: g })) : null, [groups]);
  useNavSubItems('/planner-sales', 'dashboard', 'grp', navItems, { all: true });
  const grpInBar = useDetailBarShown('/planner-sales', 'dashboard');   // 🧹 09/12 แถบกลุ่มลูกค้าบนหัวเพจวาดอยู่ ⇒ ไม่วาดช่องเลือกกลุ่มซ้ำ

  /* รวมยอด: key แถว = กลุ่ม (มุมทั้งหมด) หรือ ชื่อลูกค้า (เลือกกลุ่มแล้ว) */
  const view = useMemo(() => {
    if (!data) return null;
    const groupOf = makeGroupOf(customers, data.ships);
    const rows = new Map();
    const row = (k) => {
      if (!rows.has(k)) rows.set(k, { key: k, m: Object.fromEntries(months.map(x => [x, 0])), fc: 0, open: 0, overdue: 0 });
      return rows.get(k);
    };
    const pick = (cust) => {
      const g = groupOf(cust) || NONE;
      if (!grp) return g;
      if (g !== grp) return null;
      return String(cust || '').trim() || tr('(ไม่ระบุลูกค้า)');
    };
    let unknownQty = 0;
    for (const f of data.fcs) {
      const k = pick(f.customer); if (!k) continue;
      const mk = String(f.period_month || '').slice(0, 7);
      if (!months.includes(mk)) continue;
      const q = Number(f.qty) || 0;
      const r = row(k); r.m[mk] += q; r.fc += q;
      if (k === NONE) unknownQty += q;
    }
    for (const o of data.orders) {
      const k = pick(o.customer); if (!k) continue;
      const q = Number(o.qty) || 0;
      const r = row(k); r.open += q;
      if (o.due_date && o.due_date < today) r.overdue += q;
      if (k === NONE) unknownQty += q;
    }
    const order = grp ? null : [...groups, NONE];
    const list = [...rows.values()].sort((a, b) => order
      ? order.indexOf(a.key) - order.indexOf(b.key)
      : (b.fc + b.open) - (a.fc + a.open));
    const sum = (fn) => list.reduce((s, r) => s + fn(r), 0);
    return { list, unknownQty, fc: sum(r => r.fc), open: sum(r => r.open), overdue: sum(r => r.overdue) };
  }, [data, customers, months, grp, groups, today]);

  const setGrp = (v) => { const n = new URLSearchParams(sp); if (v) n.set('grp', v); else n.delete('grp'); setSp(n, { replace: true }); };
  const ms = monthsShort();
  const mLabel = (k) => `${ms[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`;
  const label = (k) => (k === NONE ? tr('ไม่ระบุกลุ่ม') : k);

  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      <FilterBar noClear>
        {!grpInBar && <>
        <label style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('กลุ่มลูกค้า')}</label>
        <select value={grp} onChange={e => setGrp(e.target.value)}>
          <option value="">{allOf('กลุ่ม')}</option>
          {groups.map(g => <option key={g} value={g}>{g}</option>)}
        </select>
        </>}
        <span className="spacer" />
        <span style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('ตั้งกลุ่มที่ ทะเบียนลูกค้า (หน้า Product Master)')}</span>
      </FilterBar>

      {loadFail && <div style={WARN}>{tr('โหลดทะเบียนลูกค้าไม่ได้ — จัดกลุ่มไม่ได้ ทุกยอดจะอยู่ใน "ไม่ระบุกลุ่ม"')}</div>}
      {data?.err && <div style={DANGER}>{tr('โหลด Forecast/Order ไม่ครบ')}: {data.err}</div>}
      {data?.truncated && <div style={WARN}>{tr('ข้อมูลเกินเพดานการดึง — ยอดอาจไม่ครบ')}</div>}

      {!view ? <div style={{ color: 'var(--text2)', fontSize: 12 }}>{tr('กำลังโหลด…')}</div> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <KpiTile label={tr('Forecast 6 เดือนข้างหน้า')} value={fmt(view.fc)} unit={tr('ชิ้น')} />
            <KpiTile label={tr('Order ที่ยังไม่ปิด')} value={fmt(view.open)} unit={tr('ชิ้น')} />
            <KpiTile label={tr('Order เลยกำหนดส่ง')} value={fmt(view.overdue)} unit={tr('ชิ้น')} tone={view.overdue > 0 ? 'bad' : undefined} />
            {!grp && <KpiTile label={tr('ยอดที่ชี้กลุ่มไม่ได้')} value={fmt(view.unknownQty)} unit={tr('ชิ้น')} tone={view.unknownQty > 0 ? 'warn' : undefined}
              note={tr('ชื่อลูกค้าใน Forecast/Order ไม่ตรงทะเบียน')} />}
          </div>

          <div className="card" style={{ background: 'var(--bg2-surf)', overflowX: 'auto' }}>
            <SortTable className="rec-list" style={{ width: '100%', fontSize: 12, minWidth: 720 }}>
              <thead>
                <tr>
                  <th>{grp ? tr('ลูกค้า / Ship-to') : tr('กลุ่มลูกค้า')}</th>
                  {months.map(k => <th key={k} style={{ textAlign: 'right' }}>{mLabel(k)}</th>)}
                  <th style={{ textAlign: 'right' }}>{tr('รวม Forecast')}</th>
                  <th style={{ textAlign: 'right' }}>{tr('Order ค้าง')}</th>
                  <th style={{ textAlign: 'right' }}>{tr('เลยกำหนด')}</th>
                </tr>
              </thead>
              <tbody>
                {view.list.length === 0 && (
                  <tr><td colSpan={months.length + 4} style={{ color: 'var(--text2)' }}>{tr('ไม่มี Forecast/Order ในช่วงนี้')}</td></tr>
                )}
                {view.list.map(r => (
                  <tr key={r.key}>
                    <td style={{ fontWeight: 600, color: r.key === NONE ? 'var(--amber)' : undefined }}>
                      {!grp && r.key !== NONE
                        ? <button type="button" className="tbtn" onClick={() => setGrp(r.key)}>{label(r.key)}</button>
                        : label(r.key)}
                    </td>
                    {months.map(k => <td key={k} style={{ textAlign: 'right' }}>{r.m[k] ? fmt(r.m[k]) : '—'}</td>)}
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmt(r.fc)}</td>
                    <td style={{ textAlign: 'right' }}>{fmt(r.open)}</td>
                    <td style={{ textAlign: 'right', color: r.overdue > 0 ? 'var(--red)' : undefined }}>{r.overdue ? fmt(r.overdue) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </SortTable>
          </div>
        </>
      )}
    </div>
  );
}
