/* ══ ⚡ CFO → Edit Data → บิลค่าไฟ (Scope 2) — คืน { tools, body } (05/12 · loop smf01 · คำสั่ง user "สแกนรูปบิลค่าไฟ และ OCR · import, export") ══
   · ตาราง = มิเตอร์ × เดือนที่เลือก (บิลใบเดียวต่อเดือน) · กฎล้วนอยู่ elecBill.js (มีเทส) · ฟอร์ม/นำเข้า อยู่ elecBillParts.jsx
   · เพิ่ม/แก้ไข = ฟอร์มบิล คีย์มือ · ปุ่ม 📎 แนบรูปบิล = รูปทั้งใบสัดส่วนเดิม (ไม่ครอป · 05/12 user ไม่เอา AI สแกน)
     รูปบิล = bucket ส่วนตัว `act-cfo` (มีเลขผู้ใช้ไฟ/ที่อยู่) → โชว์ด้วย signed URL
   · ลง kWh = rpc act08_bill_post (รวมบิลทุกมิเตอร์ที่ผูกกิจกรรมเดียวกัน → act08_entry · เดือนที่ยืนยันแล้วไม่แตะ)
   · Export = บิลทั้งปี · Import = แม่แบบคอลัมน์เดียวกัน (ส่งออกแล้วนำเข้ากลับได้) — ทะเบียนเอกสาร xlsx_cfo_elec_bill(_template) */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { AttachImage } from '../../components/ImageLightbox';
import { tr } from '../../utils/i18n';
import { yearDisplay } from '../../utils/dateFormat';
import { checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { actorFields } from '../../utils/actorStamp';
import { getWorkDate } from '../../utils/workDate';
import { loadDocForms } from '../../utils/docForms';
import { xlsxDocName } from '../../utils/csvDoc';
import { BILL_COLS, billToCells, sumByActivity } from './elecBill.js';
import { BUCKET, BillForm, ImportModal } from './elecBillParts';
import { FillBox } from './editParts';
import { monthKey, monthsLong, num, sel, td, th } from './editUtil.js';
import BusyButton from '../../components/BusyButton';
import ActFilterBar from '../../components/ActFilterBar';
import SortTable from '../../components/SortTable';

const BILL_SEL = 'id, meter_id, month, period_start, period_end, kwh, kwh_on_peak, kwh_off_peak, kw_demand, ft_rate, amount, invoice_no, photo, source, ocr, remark, posted_at, updated_at, updated_by_name';
const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const fN = (v) => (v == null ? '-' : nf.format(Number(v)));
const SRC = { MANUAL: 'กรอกเอง', OCR: 'สแกน', IMPORT: 'นำเข้า' };

function useBillData(year, tick, active) {
  const [got, setGot] = useState({ key: null });
  const key = `${year}|${tick}`;
  useEffect(() => {
    let alive = true;
    if (!active) return undefined;
    (async () => {
      const [m, b, a, e] = await Promise.all([
        supabase.from('act08_meter').select('id, ca_no, meter_no, name, location, department, provider, rate_type, activity_id, status').order('ca_no'),
        supabase.from('act08_elec_bill').select(BILL_SEL).gte('month', `${year}-01-01`).lte('month', `${year}-12-01`).order('month'),
        supabase.from('act08_activity').select('id, department, name, calc'),
        supabase.from('act08_entry').select('id, activity_id, month, qty, status').gte('month', `${year}-01-01`).lte('month', `${year}-12-01`),
      ]);
      if (!alive) return;
      setGot({ key, meters: m.data || [], bills: b.data || [], activities: a.data || [], entries: e.data || [],
        err: m.error?.message || b.error?.message || a.error?.message || e.error?.message || '' });
    })();
    return () => { alive = false; };
  }, [key, year, active]);
  return got.key === key ? got : null;
}

/* signed URL ของรูปบิลที่โชว์อยู่ (bucket ส่วนตัว · 1 ชม.) */
function useSignedUrls(paths) {
  const [map, setMap] = useState({ key: '', urls: {} });
  const key = paths.join('|');
  useEffect(() => {
    let alive = true;
    if (!key) return undefined;
    supabase.storage.from(BUCKET).createSignedUrls(key.split('|'), 3600).then(({ data }) => {
      if (alive) setMap({ key, urls: Object.fromEntries((data || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl])) });
    });
    return () => { alive = false; };
  }, [key]);
  return map.key === key ? map.urls : {};
}

/** @param {{ sec: string, tab: string, year: number, yearPick: any, canEdit: boolean, tick: number, q: string, reload: () => void, onLoaded?: (err:string)=>void }} p */
export default function useElecBill({ sec, tab, year, yearPick, canEdit, tick, q, reload, onLoaded }) {
  const active = tab === 'edit' && sec === 'bill';
  const today = getWorkDate();
  const [month, setMonth] = useState(() => (Number(today.slice(0, 4)) === year ? Number(today.slice(5, 7)) : 12));
  const [pick, setPick] = useState(null);
  const [form, setForm] = useState(null);
  const [imp, setImp] = useState(false);
  const [busy, setBusy] = useState(false);
  const data = useBillData(year, tick, active);
  useEffect(() => { if (data) onLoaded?.(data.err || ''); }, [data, onLoaded]);
  useEffect(() => { if (active) loadDocForms(); }, [active]);   // ชื่อไฟล์ Excel อ่านเลขฟอร์มจากทะเบียน

  const mk = monthKey(year, month);
  const mL = monthsLong();
  const monthBills = useMemo(() => (data ? data.bills.filter(b => b.month === mk) : []), [data, mk]);
  const urls = useSignedUrls(useMemo(() => monthBills.map(b => b.photo).filter(Boolean).sort(), [monthBills]));
  const actOf = useMemo(() => new Map((data?.activities || []).map(a => [a.id, a])), [data]);
  const rows = useMemo(() => {
    if (!data) return [];
    const byMeter = new Map(monthBills.map(b => [b.meter_id, b]));
    return data.meters.filter(m => m.status === 'Active' || byMeter.has(m.id)).map(m => ({ meter: m, bill: byMeter.get(m.id) || null }));
  }, [data, monthBills]);
  const needle = q.trim().toLowerCase();
  const shown = rows.filter(r => !needle || `${r.meter.ca_no} ${r.meter.meter_no || ''} ${r.meter.name} ${r.meter.location || ''} ${r.bill?.invoice_no || ''}`.toLowerCase().includes(needle));
  const current = rows.find(r => r.meter.id === pick) || null;
  const sums = useMemo(() => (data ? sumByActivity(monthBills, data.meters) : new Map()), [data, monthBills]);
  const entryOf = (aid) => data?.entries.find(e => e.activity_id === aid && e.month === mk) || null;
  const unlinked = rows.filter(r => r.bill && !r.meter.activity_id).length;
  const done = rows.filter(r => r.bill).length;

  const post = async (aid) => {
    const a = actOf.get(aid);
    const s = sums.get(aid);
    const e = entryOf(aid);
    if (!await askConfirm(`${tr('ลง kWh รวม')} ${fN(s.kwh)} kWh (${s.n} ${tr('บิล')}) ${tr('เข้าบันทึกรายเดือน')} "${a?.department} · ${a?.name}" ${tr('เดือน')} ${mL[month - 1]} ${yearDisplay(year)}${e ? ` — ${tr('แทนค่าเดิม')} ${fN(e.qty)}` : ''} ?`)) return;
    setBusy(true);
    const { data: r, error } = await supabase.rpc('act08_bill_post', { p_activity: aid, p_month: mk, p_by_name: actorFields().updated_by_name || null });
    setBusy(false);
    if (error) { toast.error(`${tr('ลง kWh ไม่สำเร็จ')}: ${error.message}`); return; }
    toast.success(`${tr('ลงแล้ว')} ${fN(r?.kwh)} kWh → ${tr('บันทึกรายเดือน')}`);
    reload();
  };

  const remove = async () => {
    const b = current?.bill;
    if (!b) return;
    if (!await askConfirm(`${tr('ลบบิล')} ${current.meter.name} ${tr('เดือน')} ${mL[month - 1]} ?${b.posted_at ? ` — ${tr('kWh ที่ลงบันทึกรายเดือนไปแล้วไม่ถูกลบ ต้องกดลงใหม่')}` : ''}`)) return;
    const res = await supabase.from('act08_elec_bill').delete().eq('id', b.id).select('id');
    if (!checkWriteRows(res, tr('ลบ'))) return;
    if (b.photo) await supabase.storage.from(BUCKET).remove([b.photo]);   // หลังนับแถวที่ลบได้ > 0 เท่านั้น
    toast.success(tr('ลบบิลแล้ว'));
    reload();
  };

  const exportYear = async () => {
    if (!data?.bills.length) { toast.info(`${tr('ปี')} ${yearDisplay(year)} ${tr('ยังไม่มีบิล')}`); return; }
    const XLSX = await import('xlsx');
    const mOf = new Map(data.meters.map(m => [m.id, m]));
    const ws = XLSX.utils.aoa_to_sheet([[...BILL_COLS.map(c => c.head), 'ชื่อมิเตอร์', 'ที่มา'],
      ...data.bills.map(b => [...billToCells(b, mOf.get(b.meter_id)), mOf.get(b.meter_id)?.name || '', SRC[b.source] || b.source])]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'bill');
    XLSX.writeFile(wb, xlsxDocName('xlsx_cfo_elec_bill', `cfo_elec_bill_${year}`));
  };

  const why = !canEdit ? 'ไม่มีสิทธิ์บันทึก CFO' : 'คลิกเลือกมิเตอร์ในตารางก่อน';
  const tools = active ? [
    { key: 'export', label: 'Export', onClick: exportYear, disabled: !data },
    { key: 'import', label: 'Import', onClick: () => setImp(true), disabled: !(canEdit && data), why: 'ไม่มีสิทธิ์บันทึก CFO' },
    { key: 'add', label: 'เพิ่ม', onClick: () => setForm({ meter_id: current && !current.bill ? current.meter.id : null }), disabled: !(canEdit && data), why: 'ไม่มีสิทธิ์บันทึก CFO' },
    { key: 'edit', label: 'แก้ไข', onClick: () => current?.bill && setForm({ ...current.bill, photoUrl: urls[current.bill.photo] }), disabled: !(canEdit && current?.bill), why: current && !current.bill ? 'มิเตอร์นี้ยังไม่มีบิลเดือนนี้ — กดเพิ่ม' : why },
    { key: 'delete', label: 'ลบ', onClick: remove, disabled: !(canEdit && current?.bill), why: current && !current.bill ? 'มิเตอร์นี้ยังไม่มีบิลเดือนนี้' : why },
  ] : [];

  const body = !active ? null : (
    <>
      <ActFilterBar>
        {yearPick}
        <select style={sel} value={month} onChange={e => { setMonth(Number(e.target.value)); setPick(null); }} aria-label={tr('เดือน')}>
          {mL.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--text2)' }}>
          {data ? `${tr('มีบิลแล้ว')} ${done}/${rows.length} ${tr('มิเตอร์')}` : tr('กำลังโหลด…')}
        </span>
      </ActFilterBar>
      {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์บันทึกข้อมูล CFO (สิทธิ์ "act_cfo:manage")')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      {data && !data.meters.length && <div style={{ fontSize: 13, color: 'var(--amber)' }}>{tr('ยังไม่มีทะเบียนมิเตอร์ — เพิ่มที่ Setting → มิเตอร์ไฟฟ้า (เลขผู้ใช้ไฟ CA + กิจกรรม Scope 2 ที่จะลง kWh)')}</div>}

      {/* ลง kWh รายกิจกรรม → บันทึกรายเดือน */}
      {[...sums.entries()].map(([aid, s]) => {
        const a = actOf.get(aid);
        const e = entryOf(aid);
        const same = e && Math.abs(Number(e.qty) - s.kwh) < 1e-6;
        const locked = e?.status === 'CONFIRMED';
        return (
          <div key={aid} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '8px 12px', fontSize: 13 }}>
            <span style={{ fontWeight: 700, color: 'var(--blue)' }}>Scope 2</span>
            <span>{a ? `${a.department} · ${a.name}` : `#${aid}`}</span>
            <span style={{ color: 'var(--text2)' }}>{tr('บิล')} {s.n} {tr('ใบ')} = <b style={{ color: 'var(--text)' }}>{fN(s.kwh)}</b> kWh</span>
            <span style={{ color: 'var(--text2)' }}>· {tr('บันทึกรายเดือน')}: <b style={{ color: same ? 'var(--green)' : e ? 'var(--amber)' : 'var(--muted)' }}>{e ? `${fN(e.qty)} kWh` : tr('ยังไม่มี')}</b>
              {locked && <span style={{ color: 'var(--green)' }}> · {tr('ยืนยันแล้ว')}</span>}</span>
            {canEdit && (
              <BusyButton style={{ marginLeft: 'auto' }} disabled={busy || locked || (same && s.posted)} onClick={() => post(aid)}
                title={locked ? tr('เดือนนี้ยืนยันแล้ว — เปิดให้แก้ที่บันทึกรายเดือนก่อน') : same && s.posted ? tr('ค่าตรงกับบิลแล้ว') : undefined}>
                ⤵ {tr('ลง kWh → บันทึกรายเดือน')}
              </BusyButton>
            )}
          </div>
        );
      })}
      {unlinked > 0 && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{unlinked} {tr('บิลเป็นของมิเตอร์ที่ยังไม่ผูกกิจกรรม — kWh ยังไม่ถูกนับ (ตั้งที่ Setting → มิเตอร์ไฟฟ้า)')}</div>}

      <FillBox>{(fit) => (
        <SortTable className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse', height: fit ? '100%' : undefined }}>
          <thead><tr>
            <th style={th}>CA</th><th style={th}>{tr('มิเตอร์')}</th>
            <th style={{ ...th, ...num }}>kWh</th><th style={{ ...th, ...num }}>On / Off Peak</th><th style={{ ...th, ...num }}>Demand (kW)</th>
            <th style={{ ...th, ...num }}>Ft</th><th style={{ ...th, ...num }}>{tr('ยอดเงิน (บาท)')}</th><th style={th}>{tr('รอบบิล')}</th>
            <th style={th}>{tr('ที่มา')}</th><th style={th}>{tr('รูป')}</th>
          </tr></thead>
          <tbody>
            {shown.map(({ meter: m, bill: b }) => {
              const on = pick === m.id;
              return (
                <tr key={m.id} onClick={() => setPick(on ? null : m.id)} onDoubleClick={() => canEdit && setForm(b ? { ...b, photoUrl: urls[b.photo] } : { meter_id: m.id })}
                  style={{ height: 1, cursor: 'pointer', background: on ? 'var(--accent-dim)' : undefined, boxShadow: on ? 'inset 3px 0 0 var(--accent)' : undefined }}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', whiteSpace: 'nowrap' }}>{m.ca_no}</td>
                  <td style={td}>{m.name}{m.status !== 'Active' && <span style={{ color: 'var(--muted)' }}> ({tr('ปิด')})</span>}
                    {!m.activity_id && <span style={{ color: 'var(--amber)', fontSize: 11 }}> · {tr('ไม่ผูกกิจกรรม')}</span>}</td>
                  <td style={{ ...td, ...num, fontWeight: 700 }}>{b ? fN(b.kwh) : <span style={{ color: 'var(--muted)', fontWeight: 400 }}>{tr('ยังไม่มีบิล')}</span>}</td>
                  <td style={{ ...td, ...num, color: 'var(--text2)' }}>{b && (b.kwh_on_peak != null || b.kwh_off_peak != null) ? `${fN(b.kwh_on_peak)} / ${fN(b.kwh_off_peak)}` : '-'}</td>
                  <td style={{ ...td, ...num }}>{b ? fN(b.kw_demand) : '-'}</td>
                  <td style={{ ...td, ...num }}>{b?.ft_rate != null ? Number(b.ft_rate).toFixed(4) : '-'}</td>
                  <td style={{ ...td, ...num }}>{b ? fN(b.amount) : '-'}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap', color: 'var(--text2)' }}>{b?.period_start ? `${b.period_start} → ${b.period_end || '?'}` : '-'}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap', color: 'var(--text2)' }}>{b ? tr(SRC[b.source] || b.source) : ''}</td>
                  <td style={td} onClick={(e) => e.stopPropagation()}>
                    {b?.photo && urls[b.photo] ? <AttachImage url={urls[b.photo]} title={`${m.name} · ${mL[month - 1]}`} alt={tr('รูปบิล')} maxHeight={36} /> : null}
                  </td>
                </tr>
              );
            })}
            {!shown.length && <tr style={{ height: 1 }}><td colSpan={10} style={{ ...td, color: 'var(--muted)', padding: 16 }}>{data ? tr('ไม่มีมิเตอร์ตามตัวกรอง') : tr('กำลังโหลด…')}</td></tr>}
            {fit && shown.length > 0 && <tr aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <td key={i} />)}</tr>}
          </tbody>
        </SortTable>
      )}</FillBox>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
        {tr('คลิกแถว = เลือก · ดับเบิลคลิก = เพิ่ม/แก้บิล · แนบรูปบิล ในฟอร์ม = เก็บรูปบิลทั้งใบไว้อ้างอิง · Export/Import = บิลทั้งปี คอลัมน์เดียวกัน')}
      </div>
      {form && data && (
        <BillForm key={form.id || `new-${form.meter_id}`} init={form.id ? form : form.meter_id ? { meter_id: form.meter_id, month: mk } : null}
          meters={data.meters} defMonth={mk} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />
      )}
      {imp && data && <ImportModal meters={data.meters} year={year} onClose={() => setImp(false)} onDone={() => { setImp(false); reload(); }} />}
    </>
  );
  return { tools, body };
}
