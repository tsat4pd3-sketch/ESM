/* ══ 🧾 Store Usage › คลัง › ปรับสต๊อก (26/12 · คำสั่ง user "ต้องมีระบบปรับสต๊อก" + "อาจใช้ไม่หมด ยกยอดมาบวกเพิ่ม") ══
   ยกมา + รับเข้า − ใช้ไป = ยกไปเดือนหน้า · นับจริงแล้วกรอก ระบบคิด "ใช้ไป" ให้ (ไม่ต้องบันทึกใช้ทีละครั้ง)
   · หน่วยงานปรับของตัวเอง · สโตร์กลาง (`?at=store`) ปรับได้เฉพาะสโตร์ · ช่องที่ไม่กรอก = ไม่แตะยอด
   🔴 ยอดเปลี่ยนระหว่างนับ (มีของเข้า/จ่าย) = DB ไม่บันทึกทั้งชุด ให้โหลดใหม่ (`su_count` เทียบ `seen`) */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import Segmented from '../../components/Segmented';
import { toast } from '../../components/Toast';
import { askConfirm } from '../../utils/askConfirm';
import { checkWrite } from '../../utils/dbWrite';
import { fetchAllPages } from '../../utils/fetchByIds';
import { addMonthsKey } from '../../utils/storeUsage';
import { monthStock, inTransitByItem } from '../../utils/suFlow';
import { getWorkDate } from '../../utils/workDate';
import { monthsShort } from '../../utils/dateFormat';
import { toneVar } from '../../utils/statusTone';
import { tr } from '../../utils/i18n';
import { num, fmt, muted, Notice, ItemTds, ITEM_COLS, Table, QtyInput, SuBar, Body, Blank, useSuTools } from './suUi';
import { loadCcItems, loadDocs, monthStart, hit } from './suData';

const SHOWN = 300;
export default function CountTab({ lead, cc, dept, store, q, tick, can, block }) {
  const [n, setN] = useState(0);
  const key = store ? '*store' : cc;
  const [state, setState] = useState({ key: null, rows: [], err: '' });
  const [vals, setVals] = useState({});
  const [f, setF] = useState('');
  const [busy, setBusy] = useState(false);
  const month = getWorkDate().slice(0, 7);
  const next = addMonthsKey(month, 1);

  useEffect(() => {
    let alive = true;
    if (!key) return () => { alive = false; };
    Promise.all([
      store ? fetchAllPages(() => supabase.from('su_items').select('id, mat_no, name, uom, store_qty, store_max').eq('is_active', true)) : loadCcItems(cc),
      fetchAllPages(() => { const x = supabase.from('su_txns').select('id, item_id, kind, cc_delta, store_delta, note').gte('created_at', monthStart()); return store ? x.neq('store_delta', 0) : x.eq('cost_center', cc); }),
      /* 01/01/2027: ยอดหน่วยงานบวกตั้งแต่สโตร์เตรียมของ ⇒ ของที่ยังมาไม่ถึงอยู่ในยอดระบบแล้ว แต่นับที่หน่วยงานไม่เจอ */
      store ? { docs: [], error: '' } : loadDocs({ cc, hist: 0 }),
    ]).then(([it, tx, dc]) => {
      if (!alive) return;
      const way = inTransitByItem(dc.docs);
      const by = {};
      for (const t of tx.rows) (by[t.item_id] ||= []).push(t);
      const rows = it.rows.map(r => {
        const id = store ? r.id : r.item_id, have = store ? r.store_qty : r.on_hand;
        return { id, coming: way[id] || 0, it: store ? r : r.su_items || {}, max: store ? r.store_max : r.max_qty, known: have != null, ...monthStock({ onHand: have, txns: by[id], field: store ? 'store_delta' : 'cc_delta' }) };
      }).sort((a, b) => String(a.it.name).localeCompare(String(b.it.name), 'th'));
      setVals({}); setState({ key, rows, err: String(it.error || tx.error || dc.error || '') });
    });
    return () => { alive = false; };
  }, [key, cc, store, tick, n]);
  const ready = !!key && state.key === key;
  const editable = ready && can && !state.err;
  const hitRows = useMemo(() => (ready ? state.rows : []).filter(r => (!f || (f === 'done' ? vals[r.id] !== undefined && vals[r.id] !== '' : r.system > 0 || !r.known)) && hit(q, r.it.name, r.it.mat_no)), [ready, state.rows, f, q, vals]);
  const rows = hitRows.slice(0, SHOWN);
  const filled = ready ? state.rows.filter(r => vals[r.id] !== undefined && vals[r.id] !== '') : [];
  const isBad = (r) => vals[r.id] !== undefined && vals[r.id] !== '' && !(Number(vals[r.id]) >= 0);
  const counted = (r) => Number(vals[r.id]) + r.coming;   // ยอดที่ลงระบบ = นับได้ที่หน่วยงาน + ของที่ยังรอรับ
  const changed = filled.filter(r => counted(r) !== r.system || !r.known);

  const save = async () => {
    const same = filled.length - changed.length;
    if (!await askConfirm({ title: `${tr('บันทึกปรับสต๊อก')} · ${store ? tr('สโตร์กลาง') : dept}`, message: `${tr('ยอดเปลี่ยน')} ${changed.length} ${tr('รายการ')}${same ? ` · ${tr('นับได้ตรง')} ${same}` : ''} · ${tr('ช่องที่ไม่ได้กรอกไม่เปลี่ยนยอด')}`, okLabel: tr('บันทึก') })) return;
    setBusy(true);
    const res = await supabase.rpc('su_count', { p_cc: store ? null : cc, p_lines: changed.map(r => ({ item_id: r.id, qty: counted(r), seen: r.system })), p_note: null });
    setBusy(false);
    if (!checkWrite(res, tr('ปรับสต๊อก'))) return;
    toast.success(`${tr('ปรับสต๊อกแล้ว')} ${res.data?.lines} ${tr('รายการ')}`); setN(x => x + 1);
  };
  const toolRow = useSuTools([{ key: 'su-count', label: 'บันทึกปรับสต๊อก', primary: true, disabled: busy || !editable || !changed.length || filled.some(isBad), onClick: save,
    why: !key ? 'เลือกหน่วยงานก่อน' : !can ? block : filled.some(isBad) ? 'มียอดนับที่ไม่ถูกต้อง' : filled.length ? 'ยอดนับตรงกับในระบบทุกรายการ' : 'กรอกยอดนับจริงก่อน' }]);
  const mName = monthsShort()[Number(next.slice(5)) - 1];

  return (
    <Body>
      <SuBar lead={lead} onClear={f ? () => setF('') : undefined}>
        <Segmented label={tr('แสดง')} value={f} onChange={setF} options={[{ value: '', label: 'ทุกรายการ' }, { value: 'have', label: 'ที่มีของ' }, { value: 'done', label: 'ที่นับแล้ว' }]} />
      </SuBar>
      {toolRow}
      {!key ? <Blank>{tr('เลือกหน่วยงานก่อน เพื่อเริ่มนับสต๊อก')}</Blank> : <>
        {ready && state.err && <Notice tone="bad">{tr('โหลดยอดไม่สำเร็จ — ยังไม่ให้ปรับสต๊อก:')} {state.err}</Notice>}
        {ready && !can && <Notice tone="info">{block}</Notice>}
        {!ready ? <Blank>{tr('กำลังโหลด…')}</Blank> : !rows.length ? !state.err && <Blank>{tr('ไม่พบรายการ')}</Blank> : (
          <Table cols={[...ITEM_COLS, 'ยกมา', 'รับเข้า', 'ยอดในระบบ', 'นับจริง', 'ใช้ไป', `${tr('ยกไป')} ${mName}`, 'MAX', 'สั่งเพิ่มได้ถึง MAX']}>
            {rows.map(r => {
              const v = vals[r.id] ?? '', on = v !== '' && !isBad(r), end = on ? counted(r) : r.system, used = r.used + (on ? r.system - counted(r) : 0);
              return (
                <tr key={r.id}><ItemTds it={r.it} unit={r.it.uom || ''} /><td style={num}>{r.known ? fmt(r.opening) : '—'}</td><td style={num}>{fmt(r.received)}</td><td style={{ ...num, fontWeight: 700 }}>{r.known ? fmt(r.system) : '—'}{r.coming > 0 && <div style={{ ...muted, fontWeight: 400, whiteSpace: 'nowrap' }}>{tr('รวมรอรับ')} {fmt(r.coming)}</div>}</td>
                  <td style={num}>{editable ? <QtyInput bad={isBad(r)} value={v} onChange={e => setVals(x => ({ ...x, [r.id]: e.target.value }))} aria-label={`${tr('นับจริง')} ${r.it.name}`} /> : '—'}</td>
                  <td style={num}>{!r.known ? '—' : used < 0 ? <span style={{ color: toneVar('warn') }}>{tr('นับได้เกิน')} {fmt(-used)}</span> : fmt(used)}</td>
                  <td style={{ ...num, fontWeight: 700 }}>{r.known || on ? fmt(end) : '—'}</td><td style={num}>{fmt(r.max)}</td><td style={num}>{Number(r.max) > 0 && (r.known || on) ? fmt(Math.max(0, Number(r.max) - end)) : '—'}</td></tr>);
            })}
          </Table>)}
        {ready && <span style={muted}>{tr('กรอกแล้ว')} {filled.length} / {state.rows.length} {tr('รายการ')}{hitRows.length > SHOWN ? ` · ${tr('แสดง')} ${SHOWN} ${tr('จาก')} ${hitRows.length} ${tr('รายการ — ใช้ช่องค้นหา')}` : ''} · {tr('ใช้ไป = ยอดในระบบ − นับจริง')}</span>}
      </>}
    </Body>
  );
}
