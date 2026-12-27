/* ══ 👥 QCC — ตัววาดฟอร์ม FM-QMR-022 … 031 (ทีละใบ · ใช้ทั้งโหมดแก้และดูอย่างเดียว) · 06/12 · loop smf01 ══
   · state ฟอร์มเป็น object เดียว (`forms`) — แก้ผ่าน `onSet(path, value)` เท่านั้น (path = ['023','rows',0,'problem'])
   · สูตรทั้งหมดอยู่ `qcc.js` (คะแนน 023 · พาเรโต 025 · ค่าใช้จ่าย/คืนทุน 030 · เทียบเป้า 028) — ไฟล์นี้วาดอย่างเดียว
   · พาเรโต 025 = `<ParetoChart>` กลาง (ห้ามวาดแท่งเอง · CLAUDE.md §Pareto) · กราฟอยู่เหนือตาราง
   · รูป 4 ช่อง (survey · fishbone · before · after) — ครอป 16:9 ที่ QccModal (`onPhoto(slot)`) */
import { AttachImage } from '../../components/ImageLightbox';
import ParetoChart from '../../components/ParetoChart';
import { classifyAbc } from '../../utils/pareto';
import { tr } from '../../utils/i18n';
import { monthsShort } from '../../utils/dateFormat';
import { CRITERIA, FISH, STEPS, SURVEY_DAYS, costTotal, daySum, monthsBetween, paretoRows, paybackMonths, targetMet, topicScore } from './qcc.js';
import Icon from '../../components/Icon';
import Field from '../../components/Field';

const inp = { width: '100%', padding: '6px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' };
const area = { ...inp, minHeight: 64, resize: 'vertical' };
const lab = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 4 };
const th = { background: 'var(--bg3)', color: 'var(--text2)', fontWeight: 700, fontSize: 12, padding: '6px 6px', textAlign: 'center', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };
const td = { padding: '4px 6px', fontSize: 13, color: 'var(--text)', borderTop: '1px solid var(--border)', verticalAlign: 'top' };
const tdc = { ...td, textAlign: 'center', verticalAlign: 'middle' };
const tdn = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums', verticalAlign: 'middle' };
const wrap = { overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' };
const grid = (min) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`, gap: 12, alignContent: 'start' });
const money = (n) => (n == null ? '-' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const empty = (cols, msg) => <tr><td colSpan={cols} style={{ ...tdc, color: 'var(--muted)', padding: 14 }}>{tr(msg)}</td></tr>;

/** ช่องรูป 16:9 */
export function PhotoSlot({ label, url, ro, onPick }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={lab}>{tr(label)}</label>
      {url ? <AttachImage url={url} maxHeight={180} title={tr(label)} />
        : <div style={{ aspectRatio: '16 / 9', maxHeight: 180, display: 'grid', placeItems: 'center', background: 'var(--bg3)', border: '1px dashed var(--border2)', borderRadius: 'var(--r-md)', fontSize: 12, color: 'var(--muted)' }}>{tr('ยังไม่มีรูป (16:9)')}</div>}
      {!ro && <button type="button" className="pg-btn" onClick={onPick}><Icon glyph="📷" size="1em" /> {tr(url ? 'เปลี่ยนรูป' : 'เพิ่มรูป')}</button>}
    </div>
  );
}

/**
 * @param {{ code: string, forms: any, onSet: (path: any[], v: any) => void, ro: boolean,
 *           start: string, end: string, photoUrl: (slot: string) => string|null, onPhoto: (slot: string) => void }} p
 */
export default function QccFormBody({ code, forms, onSet, ro, start, end, photoUrl, onPhoto }) {
  const f = forms || {};
  const g = (path) => path.reduce((o, k) => (o == null ? undefined : o[k]), f);
  const I = (path, ph = '', extra = {}) => <input style={inp} value={g(path) ?? ''} placeholder={ph ? tr(ph) : undefined} disabled={ro} onChange={e => onSet(path, e.target.value)} {...extra} />;
  const N = (path) => <input style={{ ...inp, textAlign: 'right' }} type="number" min="0" step="any" value={g(path) ?? ''} disabled={ro} onChange={e => onSet(path, e.target.value)} />;
  const T = (path, rows = 3, ph = '') => <textarea style={{ ...area, minHeight: rows * 20 + 24 }} value={g(path) ?? ''} placeholder={ph ? tr(ph) : undefined} disabled={ro} onChange={e => onSet(path, e.target.value)} />;
  const rowsOf = (path) => g(path) || [];
  const addRow = (path, blank) => onSet(path, [...rowsOf(path), blank]);
  const delRow = (path, i) => onSet(path, rowsOf(path).filter((_, k) => k !== i));
  const Add = ({ path, blank, label }) => (ro ? null : <div><button type="button" className="pg-btn" onClick={() => addRow(path, blank)}>＋ {tr(label)}</button></div>);
  const Del = ({ path, i }) => (ro ? null : <button type="button" onClick={() => delRow(path, i)} title={tr('ลบแถว')} aria-label={tr('ลบแถว')}
    style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 14 }}>✕</button>);

  if (code === '022') {
    const n = Math.max(1, Math.min(12, monthsBetween(start, end)));
    const m0 = Number(String(start || '').slice(5, 7)) || 1;
    const mS = monthsShort();
    const months = Array.from({ length: n }, (_, i) => mS[(m0 - 1 + i) % 12]);
    const has = (s, kind, w) => (g(['022', 'steps', s, kind]) || []).includes(w);
    const toggle = (s, kind, w) => {
      if (ro) return;
      const cur = g(['022', 'steps', s, kind]) || [];
      onSet(['022', 'steps', s, kind], cur.includes(w) ? cur.filter(x => x !== w) : [...cur, w].sort((a, b) => a - b));
    };
    const cell = (s, kind, w) => {
      const on = has(s, kind, w);
      const c = kind === 'plan' ? 'var(--blue)' : 'var(--green)';
      return (
        <td key={w} style={{ padding: 1, borderTop: '1px solid var(--border)', borderLeft: w % 4 === 0 ? '1px solid var(--border)' : undefined }}>
          <button type="button" disabled={ro} onClick={() => toggle(s, kind, w)} aria-label={`${tr(kind === 'plan' ? 'แผน' : 'ทำจริง')} ${months[Math.floor(w / 4)]} W${(w % 4) + 1}`}
            style={{ width: 16, height: 14, display: 'block', margin: 'auto', borderRadius: 3, border: `1px solid ${on ? c : 'var(--border)'}`, background: on ? c : 'transparent', opacity: on ? 0.75 : 1, cursor: ro ? 'default' : 'pointer', padding: 0 }} />
        </td>
      );
    };
    return (
      <>
        <div style={grid(280)}>
          <Field label={tr('เป้าหมาย')}>{T(['022', 'goal'], 2, 'เช่น ลดเวลาเปลี่ยนแม่พิมพ์ จาก 40 เหลือ 25 นาที')}</Field>
          <Field label={tr('เหตุผลที่เลือกเรื่องนี้')}>{T(['022', 'reason'], 2)}</Field>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text2)' }}>
          {tr('คลิกช่องสัปดาห์เพื่อทำเครื่องหมาย · แถวบน = แผน (ฟ้า) · แถวล่าง = ทำจริง (เขียว) · ความคืบหน้านับจากขั้นที่มีช่อง "ทำจริง"')}
        </div>
        <div style={wrap}>
          <table style={{ borderCollapse: 'collapse', minWidth: '100%' }}>
            <thead>
              <tr>
                <th style={{ ...th, textAlign: 'left', position: 'sticky', left: 0, zIndex: 1 }} rowSpan={2}>{tr('ขั้นตอน (PDCA)')}</th>
                <th style={th} rowSpan={2} />
                {months.map((m, i) => <th key={i} style={{ ...th, borderLeft: '1px solid var(--border)' }} colSpan={4}>{m}</th>)}
              </tr>
              <tr>{months.flatMap((_, i) => [1, 2, 3, 4].map(w => <th key={`${i}${w}`} style={{ ...th, padding: '2px 0', fontWeight: 400, fontSize: 11, borderLeft: w === 1 ? '1px solid var(--border)' : undefined }}>{w}</th>))}</tr>
            </thead>
            <tbody>
              {STEPS.map(([phase, label], s) => [
                <tr key={`${s}p`}>
                  <td rowSpan={2} style={{ ...td, position: 'sticky', left: 0, background: 'var(--card)', minWidth: 230, verticalAlign: 'middle' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text2)', marginRight: 6 }}>{phase}</span>{tr(label)}
                  </td>
                  <td style={{ ...tdc, fontSize: 11, color: 'var(--blue)' }}>{tr('แผน')}</td>
                  {Array.from({ length: n * 4 }, (_, w) => cell(s, 'plan', w))}
                </tr>,
                <tr key={`${s}a`}>
                  <td style={{ ...tdc, fontSize: 11, color: 'var(--green)', borderTop: 'none' }}>{tr('จริง')}</td>
                  {Array.from({ length: n * 4 }, (_, w) => cell(s, 'actual', w))}
                </tr>,
              ])}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  if (code === '023') {
    const rows = rowsOf(['023', 'rows']);
    const best = Math.max(0, ...rows.map(topicScore));
    const S = (path) => (
      <select style={{ ...inp, width: 52, padding: '4px' }} value={g(path) || ''} disabled={ro} onChange={e => onSet(path, Number(e.target.value) || 0)}>
        <option value="">-</option>{[1, 2, 3].map(v => <option key={v} value={v}>{v}</option>)}
      </select>
    );
    return (
      <>
        <div style={wrap}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>
              <th style={{ ...th, textAlign: 'left', minWidth: 220 }}>{tr('ปัญหาที่นำมาทำกิจกรรม')}</th>
              <th style={{ ...th, minWidth: 110 }}>{tr('ผู้เสนอ')}</th>
              {CRITERIA.map((c, i) => <th key={i} style={{ ...th, whiteSpace: 'normal', fontSize: 11, maxWidth: 82, fontWeight: 600 }}>{tr(c)}</th>)}
              <th style={th}>{tr('ความถี่')}</th><th style={th}>{tr('ความรุนแรง')}</th><th style={th}>{tr('ความเป็นไปได้')}</th>
              <th style={th}>{tr('คะแนน')}</th><th style={th} />
            </tr></thead>
            <tbody>
              {rows.map((r, k) => {
                const sc = topicScore(r);
                const top = best > 0 && sc === best;
                return (
                  <tr key={k} style={top ? { background: 'var(--green-dim)' } : undefined}>
                    <td style={td}>
                      {I(['023', 'rows', k, 'problem'], '', { maxLength: 300 })}
                      <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                        {I(['023', 'rows', k, 'freqNote'], 'ความถี่ เช่น 6 ครั้ง/เดือน')}
                        {I(['023', 'rows', k, 'severityNote'], 'ความรุนแรง เช่น 40 นาที x 6 ครั้ง')}
                      </div>
                    </td>
                    <td style={td}>{I(['023', 'rows', k, 'proposer'])}</td>
                    {CRITERIA.map((_, c) => (
                      <td key={c} style={tdc}><input type="checkbox" disabled={ro} checked={!!r.criteria?.[c]} aria-label={tr(CRITERIA[c])}
                        onChange={e => { const v = [...(r.criteria || CRITERIA.map(() => false))]; v[c] = e.target.checked; onSet(['023', 'rows', k, 'criteria'], v); }} /></td>
                    ))}
                    <td style={tdc}>{S(['023', 'rows', k, 'freq'])}</td>
                    <td style={tdc}>{S(['023', 'rows', k, 'severity'])}</td>
                    <td style={tdc}>{S(['023', 'rows', k, 'feasible'])}</td>
                    <td style={{ ...tdc, fontWeight: 800 }}>{sc || '-'}{top ? ' ★' : ''}</td>
                    <td style={tdc}><Del path={['023', 'rows']} i={k} /></td>
                  </tr>
                );
              })}
              {!rows.length && empty(14, 'ยังไม่มีหัวข้อปัญหา')}
            </tbody>
          </table>
        </div>
        <Add path={['023', 'rows']} blank={{ problem: '', proposer: '', criteria: CRITERIA.map(() => false), freq: 0, severity: 0, feasible: 0 }} label="เพิ่มหัวข้อปัญหา" />
        <div style={{ fontSize: 12, color: 'var(--text2)' }}>
          {tr('คะแนน = ความถี่ × ความรุนแรง × ความเป็นไปได้ (ข้อละ 1–3) · แถวคะแนนสูงสุด (★) = หัวข้อที่เลือก · ความเป็นไปได้: 3 แก้ไขได้เอง · 2 อาศัยหน่วยงานอื่น · 1 จ้างภายนอก')}
        </div>
      </>
    );
  }

  if (code === '024') {
    const items = rowsOf(['024', 'items']);
    const daily = Boolean(g(['024', 'daily']));
    const dayIn = { ...inp, width: 46, padding: '4px 3px', textAlign: 'right', fontSize: 12 };
    return (
      <>
        <div style={grid(220)}>
          <Field label={tr('สำรวจปัญหาเดือน')}>{I(['024', 'month'], 'เช่น มีนาคม 2026')}</Field>
          <Field label={tr('หน่วย')}>{I(['024', 'unit'], 'เช่น นาที/เดือน')}</Field>
          <Field label={tr('อ้างอิงแหล่งที่มาของข้อมูล')}>{I(['024', 'source'], 'เช่น ใบรายงานการผลิตประจำวัน')}</Field>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text)', cursor: ro ? 'default' : 'pointer', width: 'fit-content' }}>
          <input type="checkbox" checked={daily} disabled={ro} onChange={e => onSet(['024', 'daily'], e.target.checked)} />
          {tr('กรอกรายวัน 1–30 (ผลรวมคิดให้เอง)')}
        </label>
        <div style={{ fontSize: 12, color: 'var(--text2)' }}>
          {tr('( ก่อนการแก้ไข เพื่อนำไปเปรียบเทียบกับผลหลังการแก้ไข · ฟอร์ม 025 พาเรโต้คำนวณจากตารางนี้ให้เอง )')}
          {daily && <> · {tr('ช่องว่าง = ไม่ได้บันทึก (ไม่นับเป็น 0)')}</>}
        </div>
        <div style={wrap}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>
              <th style={{ ...th, textAlign: 'left', ...(daily ? { position: 'sticky', left: 0, zIndex: 1, minWidth: 200 } : {}) }}>{tr('รายละเอียดปัญหาที่พบ')}</th>
              {daily && Array.from({ length: SURVEY_DAYS }, (_, d) => <th key={d} style={{ ...th, padding: '6px 2px', fontWeight: 400, fontSize: 11 }}>{d + 1}</th>)}
              <th style={{ ...th, width: daily ? 90 : 160, ...(daily ? { position: 'sticky', right: 0, zIndex: 1 } : {}) }}>{tr('ผลรวม')}</th>{!daily && <th style={{ ...th, width: 36 }} />}
            </tr></thead>
            <tbody>
              {items.map((r, k) => (
                <tr key={k}>
                  <td style={daily ? { ...td, position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1 } : td}>
                    {daily ? <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>{I(['024', 'items', k, 'name'], '', { maxLength: 200 })}<Del path={['024', 'items']} i={k} /></div> : I(['024', 'items', k, 'name'], '', { maxLength: 200 })}
                  </td>
                  {daily && Array.from({ length: SURVEY_DAYS }, (_, d) => (
                    <td key={d} style={{ ...td, padding: '4px 1px' }}>
                      <input style={dayIn} type="number" min="0" step="any" value={r?.days?.[d] ?? ''} disabled={ro} aria-label={`${r?.name || tr('รายการ')} ${tr('วันที่')} ${d + 1}`}
                        onChange={e => { const days = Array.from({ length: SURVEY_DAYS }, (_, i) => r?.days?.[i] ?? ''); days[d] = e.target.value; onSet(['024', 'items', k, 'days'], days); }} />
                    </td>
                  ))}
                  <td style={daily ? { ...tdn, fontWeight: 700, position: 'sticky', right: 0, background: 'var(--card)', zIndex: 1, boxShadow: 'inset 1px 0 0 var(--border)' } : td}>{daily ? (daySum(r?.days) == null ? '-' : money(daySum(r?.days))) : N(['024', 'items', k, 'value'])}</td>
                  {!daily && <td style={tdc}><Del path={['024', 'items']} i={k} /></td>}
                </tr>
              ))}
              {!items.length && empty(daily ? SURVEY_DAYS + 2 : 3, 'ยังไม่มีรายการ')}
            </tbody>
          </table>
        </div>
        <Add path={['024', 'items']} blank={{ name: '', value: '' }} label="เพิ่มรายการปัญหา" />
        <div style={{ maxWidth: 520 }}><PhotoSlot label="รูป / กราฟเพิ่มเติม (ถ้ามี)" url={photoUrl('survey')} ro={ro} onPick={() => onPhoto('survey')} /></div>
      </>
    );
  }

  if (code === '025') {
    const rows = paretoRows(f);
    const unit = f['024']?.unit || '';
    if (!rows.length) return <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ตารางนี้คำนวณจาก FM-QMR-024 ให้เอง · กรอกรายการปัญหาและผลรวมในฟอร์ม 024 ก่อน')}</div>;
    return (
      <>
        <ParetoChart rows={classifyAbc(rows, r => r.value)} unit={unit} height={300} />
        <div style={wrap}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{['ลำดับ', 'รายละเอียดของปัญหา', `จำนวน${unit ? ` (${unit})` : ''}`, 'จำนวนสะสม', 'เปอร์เซ็นต์', 'เปอร์เซ็นต์สะสม'].map((h, i) => <th key={i} style={{ ...th, textAlign: i === 1 ? 'left' : 'center' }}>{tr(h)}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, k) => (
                <tr key={k}>
                  <td style={tdc}>{k + 1}</td><td style={td}>{r.name}</td>
                  <td style={tdn}>{money(r.value)}</td><td style={tdn}>{money(r.cum)}</td>
                  <td style={tdn}>{r.pct.toFixed(1)}%</td><td style={tdn}>{r.cumPct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('คำนวณจาก FM-QMR-024 · ปัญหาที่รวมกันถึงราว 80% แรก = กลุ่มที่ควรแก้ก่อน')}{f['024']?.month ? ` · ${f['024'].month}` : ''}</div>
      </>
    );
  }

  if (code === '026') {
    return (
      <>
        <Field label={tr('ปัญหา (หัวปลา)')}>{I(['026', 'problem'], '', { maxLength: 300 })}</Field>
        <div style={grid(220)}>
          {FISH.map(([k, label]) => <Field key={k} label={tr(label)}>{T(['026', 'causes', k], 4, 'สาเหตุทีละบรรทัด')}</Field>)}
        </div>
        <div style={{ maxWidth: 520 }}><PhotoSlot label="รูปผังก้างปลา (ถ้ามี)" url={photoUrl('fishbone')} ro={ro} onPick={() => onPhoto('fishbone')} /></div>
      </>
    );
  }

  if (code === '027') {
    const rows = rowsOf(['027', 'rows']);
    return (
      <>
        <div style={wrap}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{['ปัญหา What / When', 'สาเหตุ Why', 'การแก้ไข How / Where', 'ผู้รับผิดชอบ Who', 'กำหนดเสร็จ', ''].map((h, i) => <th key={i} style={{ ...th, textAlign: 'left' }}>{h ? tr(h) : null}</th>)}</tr></thead>
            <tbody>
              {rows.map((_, k) => (
                <tr key={k}>
                  <td style={td}>{T(['027', 'rows', k, 'what'], 2)}</td>
                  <td style={td}>{T(['027', 'rows', k, 'why'], 2)}</td>
                  <td style={td}>{T(['027', 'rows', k, 'how'], 2)}<div style={{ marginTop: 4 }}>{I(['027', 'rows', k, 'where'], 'แก้ที่ไหน')}</div></td>
                  <td style={{ ...td, minWidth: 120 }}>{I(['027', 'rows', k, 'who'])}</td>
                  <td style={{ ...td, minWidth: 110 }}>{I(['027', 'rows', k, 'when'], 'เช่น พ.ค. 2026')}</td>
                  <td style={tdc}><Del path={['027', 'rows']} i={k} /></td>
                </tr>
              ))}
              {!rows.length && empty(6, 'ยังไม่มีรายการแก้ไข')}
            </tbody>
          </table>
        </div>
        <Add path={['027', 'rows']} blank={{ what: '', why: '', how: '', who: '', when: '', where: '' }} label="เพิ่มรายการแก้ไข" />
      </>
    );
  }

  if (code === '028') {
    const x = f['028'] || {};
    const met = targetMet(x);
    return (
      <>
        <Field label={tr('หัวข้อที่ปรับปรุง')}>{I(['028', 'topic'], '', { maxLength: 300 })}</Field>
        <div style={grid(300)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <PhotoSlot label="รูปก่อนการแก้ไข (16:9)" url={photoUrl('before')} ro={ro} onPick={() => onPhoto('before')} />
            <Field label={tr('ก่อนการแก้ไข')}>{T(['028', 'before'], 3)}</Field>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <PhotoSlot label="รูปหลังการแก้ไข (16:9)" url={photoUrl('after')} ro={ro} onPick={() => onPhoto('after')} />
            <Field label={tr('หลังการแก้ไข')}>{T(['028', 'after'], 3)}</Field>
          </div>
        </div>
        <div style={grid(160)}>
          <Field label={tr('เป้าหมาย')}>
            <select style={inp} value={x.direction || 'up'} disabled={ro} onChange={e => onSet(['028', 'direction'], e.target.value)}>
              <option value="up">{tr('ให้เพิ่มขึ้น')}</option><option value="down">{tr('ให้ลดลง')}</option>
            </select>
          </Field>
          <Field label={tr('หน่วย')}>{I(['028', 'unit'], 'เช่น นาที')}</Field>
          <Field label={tr('ค่าเป้าหมาย')}>{I(['028', 'target'], '', { inputMode: 'decimal' })}</Field>
          <Field label={tr('ผลจริง (หลังการแก้ไข)')}>{I(['028', 'actual'], '', { inputMode: 'decimal' })}</Field>
        </div>
        {met != null && (
          <div style={{ fontSize: 14, fontWeight: 700, color: met ? 'var(--green)' : 'var(--red)' }}>
            {met ? `✅ ${tr('ถึงเป้าหมาย')}` : `⚠️ ${tr('ยังไม่ถึงเป้าหมาย')}`} · {x.actual} / {x.target} {x.unit || ''}
          </div>
        )}
      </>
    );
  }

  if (code === '029') {
    const rows = rowsOf(['029', 'rows']);
    return (
      <>
        <div style={wrap}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{['รายละเอียดของมาตรฐานการทำงาน', 'WI. NO.', 'SOP. NO.', 'เอกสารอื่นๆ (CHECK SHEET, IS, OJT)', ''].map((h, i) => <th key={i} style={{ ...th, textAlign: 'left' }}>{h ? tr(h) : null}</th>)}</tr></thead>
            <tbody>
              {rows.map((_, k) => (
                <tr key={k}>
                  <td style={{ ...td, minWidth: 260 }}>{T(['029', 'rows', k, 'topic'], 2)}</td>
                  <td style={td}>{I(['029', 'rows', k, 'wi'])}</td>
                  <td style={td}>{I(['029', 'rows', k, 'sop'])}</td>
                  <td style={td}>{I(['029', 'rows', k, 'other'])}</td>
                  <td style={tdc}><Del path={['029', 'rows']} i={k} /></td>
                </tr>
              ))}
              {!rows.length && empty(5, 'ยังไม่มีมาตรฐาน')}
            </tbody>
          </table>
        </div>
        <Add path={['029', 'rows']} blank={{ topic: '', wi: '', sop: '', other: '' }} label="เพิ่มมาตรฐาน" />
      </>
    );
  }

  if (code === '030') {
    const rows = rowsOf(['030', 'costs']);
    const total = costTotal(f);
    const pb = paybackMonths(f);
    return (
      <>
        <div style={wrap}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{['หัวข้อที่ปรับปรุง / รายการ', 'จำนวน', 'ค่าแรง (บาท)', 'อื่นๆ (บาท)', 'รวม (บาท)', ''].map((h, i) => <th key={i} style={{ ...th, textAlign: i === 0 ? 'left' : 'center' }}>{h ? tr(h) : null}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, k) => (
                <tr key={k}>
                  <td style={{ ...td, minWidth: 220 }}>{I(['030', 'costs', k, 'item'], '', { maxLength: 200 })}</td>
                  <td style={{ ...td, width: 110 }}>{I(['030', 'costs', k, 'qty'], 'เช่น 1 Set')}</td>
                  <td style={{ ...td, width: 130 }}>{N(['030', 'costs', k, 'labor'])}</td>
                  <td style={{ ...td, width: 130 }}>{N(['030', 'costs', k, 'other'])}</td>
                  <td style={tdn}>{money((Number(r.labor) || 0) + (Number(r.other) || 0))}</td>
                  <td style={tdc}><Del path={['030', 'costs']} i={k} /></td>
                </tr>
              ))}
              {!rows.length && empty(6, 'ยังไม่มีค่าใช้จ่าย')}
              <tr><td colSpan={4} style={{ ...td, fontWeight: 700 }}>{tr('ค่าใช้จ่ายรวม')}</td><td style={{ ...tdn, fontWeight: 800 }}>{money(total)}</td><td style={td} /></tr>
            </tbody>
          </table>
        </div>
        <Add path={['030', 'costs']} blank={{ item: '', qty: '', labor: '', other: '' }} label="เพิ่มค่าใช้จ่าย" />
        <div style={grid(300)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Field label={tr('ผลที่คิดเป็นเงินได้')}>{T(['030', 'money'], 3)}</Field>
            <Field label={tr('ผลตอบแทน (บาท/เดือน)')}>{N(['030', 'perMonth'])}</Field>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{tr('ระยะเวลาคืนทุน')}: {pb == null ? <span style={{ color: 'var(--muted)', fontWeight: 400 }}>{tr('ยังคิดไม่ได้ (ไม่มีผลตอบแทน/เดือน)')}</span> : `${pb} ${tr('เดือน')}`}</div>
          </div>
          <Field label={tr('ผลที่คิดเป็นเงินไม่ได้')}>{T(['030', 'nonMoney'], 6)}</Field>
        </div>
      </>
    );
  }

  if (code === '031') {
    return (
      <>
        <div style={grid(260)}>
          <Field label={tr('ผลทางตรง')}>{T(['031', 'direct'], 5)}</Field>
          <Field label={tr('ผลทางอ้อม')}>{T(['031', 'indirect'], 5)}</Field>
          <Field label={tr('อุปสรรค')}>{T(['031', 'obstacles'], 5)}</Field>
        </div>
        <Field label={tr('แผนงานในอนาคต (หัวข้อกิจกรรมต่อไป)')}>{T(['031', 'future'], 3)}</Field>
      </>
    );
  }
  return null;
}
