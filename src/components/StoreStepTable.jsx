import StepTable from './StepTable';
import KpiTile from './KpiTile';
import useFitHeight from '../utils/useFitHeight';
import { SLIP_KIND, STEP_COLS, slipBad, stepAt, stepSkip } from '../utils/storeSlips';
import { ageText } from '../utils/stockReceipts';
import { fmtDateTime } from '../utils/dateFormat';
import { tr, unitDays } from '../utils/i18n';

/* 🧭 ตาราง Step ของ Store › รับเข้า / จ่ายออก (30/12 · user "ดำเนินการ" · UI §6.79) — แถวจาก utils/storeSlips.js
   กล่องสรุปเหนือตาราง = ค้างกี่ใบต่อขั้น (กด = กรอง · user 30/12) · หัวคอลัมน์ขั้น = ขั้นไหน · ใครทำ (กด = กรองเหมือนกัน) · ช่องที่เส้นหยุด = รอมานานแค่ไหน */
const num = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 }));
/** เกิน 1 วัน = บอกเป็นวัน (เศษชั่วโมงอยู่ในป้ายลอย) */
const waited = (min) => (min != null && min >= 1440 ? `${Math.floor(min / 1440)} ${unitDays(Math.floor(min / 1440))}` : ageText(min));

export default function StoreStepTable({ rows, all, direction, step, onStep, pageKey, onPage, rowProps }) {
  const [box, height] = useFitHeight();
  const cols = [{ label: 'MAT SAP', width: 92 }, { label: 'พาร์ท' }, { label: 'จำนวน', width: 88 }, { label: 'ประเภท', width: 150 },
    { label: direction === 'out' ? 'ส่งไปที่' : 'มาจาก', width: 220 }, { label: 'เปิดใบ', width: 124 }];
  const steps = STEP_COLS[direction];
  return (<>
    <div className="step-sum">
      {steps.map((s, i) => <KpiTile key={s.key} compact style={{ padding: '8px 16px' }} hero={step === s.key} label={tr(s.label)} value={all.filter(x => stepAt(x) === i).length} unit={tr('ใบ')} note={tr(s.who)}
        title={step === s.key ? tr('กดอีกครั้งเพื่อดูทุกขั้น') : `${tr('ดูเฉพาะขั้น')} ${tr(s.label)}`} onClick={() => onStep(step === s.key ? '' : s.key)} />)}
    </div>
    <div ref={box} style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', overflow: 'auto', maxHeight: height || 'max(320px, calc(100vh - 510px))' }}>
      <StepTable minWidth={1200} stepWidth={128} cols={cols} steps={steps} active={step} onStep={onStep} rows={rows} rowKey={s => s.key} rowProps={rowProps} pageSize={25} pageKey={pageKey} onPage={onPage}
        cells={s => [
          <td key="m">{s.mat ? <b>{s.mat}</b> : '—'}</td>, <td key="n">{s.name || '—'}</td>,
          <td key="q" data-sort={s.qty ?? ''} style={num}>{fmt(s.qty)}{s.uom ? ` ${tr(s.uom)}` : ''}</td>,
          <td key="k">{tr(SLIP_KIND[s.kind])}{s.slips > 1 ? ` · ${fmt(s.slips)} ${tr('ใบ')}` : ''}</td>,
          <td key="p">{s.place || '—'}</td>, <td key="a" data-sort={s.at || ''}>{s.at ? fmtDateTime(s.at) : '—'}</td>]}
        flow={s => ({ at: stepAt(s), skip: stepSkip(s), tone: slipBad(s) ? 'bad' : 'good',
          text: s.min == null ? tr(s.status) : waited(s.min), title: `${tr(s.status)}${s.min == null ? '' : ` · ${tr('รอมา')} ${ageText(s.min)}`}` })} />
    </div>
  </>);
}
