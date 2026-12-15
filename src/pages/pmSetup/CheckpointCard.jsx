/* 📦 CheckpointCard ของหน้า /pm-setup (แยกจาก `src/pages/PMSetup.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลักอยู่ที่ไฟล์เดิม */
import CommitInput from '../../components/CommitInput';
import { AM_FREQS, amFreqOf, AM_FREQ_META } from '../../utils/amCheckFreq';   // 🗓️ รอบตรวจรายหัวข้อ AM (26/11)
import { AM_CHECKERS, amCheckerOf, AM_CHECKER_META } from '../../utils/amChecker';
import PointCardShell from '../../components/inspect/PointCardShell';
import CalcFormulaField from '../../components/inspect/CalcFormulaField';
import { tr } from '../../utils/i18n';
import { isSafetyDevice, SAFETY_DEVICE_LABEL, SAFETY_DEVICE_HINT } from '../../utils/safetyDevice';   // 🛡️ 08/12
import { S } from './shared';
import Icon from '../../components/Icon';
import { AXIS_XY, isXyCp } from '../../utils/cpReadings';   // 📏 15/12

// ─── CheckpointCard ───────────────────────────────────────────────────────────
export function CheckpointCard({ cp, label, onChange, onDelete, onDuplicate, onCpImage, isPinning, onPinToggle, onUnpin, hasImage, categories, allCategories, methods, calcOptions, calcIssues, isAm = false }) {
  const isVar = cp.type === 'variable'
  // ถ้าหมวดที่เลือกไว้เดิมไม่อยู่ในลิสต์ที่กรองแล้ว (เช่น jig เก่า) ยังต้องโชว์ไม่ให้หาย
  const catOpts = cp.category && !(categories ?? []).some(c => c.code === cp.category)
    ? [...(categories ?? []), (allCategories ?? []).find(c => c.code === cp.category)].filter(Boolean)
    : (categories ?? [])
  return (
    <PointCardShell label={label} pinned={cp.x_pos != null} isPinning={isPinning} canPin={hasImage}
      onPinToggle={onPinToggle} onUnpin={onUnpin} onDelete={onDelete}
      closeup={{ preview: cp._imgPreview, onPick: onCpImage, onClear: () => onChange({ _imgFile: null, _imgPreview: null, image_path: null }) }}
      extra={isVar && !isXyCp(cp) && (
        <button type="button" onClick={onDuplicate} title={tr('ทำสำเนาจุดนี้เป็นอีกแกน (X↔Y) — copy ชื่อ/tool ให้ กรอกแค่ spec')}
          style={{ padding: '3px 8px', borderRadius: 'var(--r-md)', fontSize: 11, fontWeight: 600, cursor: 'pointer', border: '1px solid var(--border2)', background: 'var(--bg3-surf)', color: 'var(--muted)' }}>
          {tr('⧉ อีกแกน')}
        </button>
      )}>
      <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
        <input value={cp.name} onChange={e => onChange({ name: e.target.value })} placeholder={tr('ชื่อจุดตรวจสอบ เช่น LP1')} />
        {/* 🔴 ช่องนี้ = ตัวจัดกลุ่มการ์ด (groupCheckpoints + <div key={g.name}>) ⇒ ถ้าส่งค่าออกทุก
            keystroke การ์ดจะย้ายกลุ่ม/ถูก unmount ทุกตัวอักษร = หลุดโฟกัส ต้องคลิกกลับทุกครั้ง
            ⇒ ต้องเป็น <CommitInput> {tr('(ส่งค่าตอน blur/Enter) ห้ามเปลี่ยนกลับเป็น')} <input> */}
        <CommitInput value={cp.group_name ?? ''} onCommit={v => onChange({ group_name: v })}
          placeholder={tr('กลุ่ม/หัวข้อ (Item) เช่น Locate Pin')} list="cp-group-options" />
      </div>

      <div className="mgrid" style={S.inputRow}>
        <div style={{ marginBottom: 10 }}>
          <label style={S.label}>{tr('ประเภท (Category)')}</label>
          <select value={cp.category ?? ''} onChange={e => onChange({ category: e.target.value || null })}>
            <option value="">{tr('— ไม่ระบุ —')}</option>
            {catOpts.map(c => <option key={c.code} value={c.code}>{c.code} — {tr(c.label)}</option>)}
          </select>
        </div>
        <div style={{ marginBottom: 10 }}>
          <label style={S.label}>{tr('วิธีการตรวจสอบ')}</label>
          <select value={cp.checking_method ?? ''} onChange={e => onChange({ checking_method: e.target.value || null })}>
            <option value="">{tr('— ไม่ระบุ —')}</option>
            {(methods ?? []).map(m => <option key={m.code} value={m.code}>{tr(m.label)}</option>)}
          </select>
        </div>
      </div>
      {/* 🛡️ Safety device (08/12 · utils/safetyDevice.js) — ทุกชนิดหัวข้อ ทั้งใบ AM/PM · ป้ายอย่างเดียว ไม่เปลี่ยนวิธีตรวจ */}
      <label title={tr(SAFETY_DEVICE_HINT)} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text2)', marginBottom: 10, cursor: 'pointer' }}>
        <input type="checkbox" checked={isSafetyDevice(cp)} onChange={e => onChange({ is_safety_device: e.target.checked })} />
        <Icon glyph="🛡" size="1em" /> {SAFETY_DEVICE_LABEL} <span style={{ color: 'var(--muted)' }}>{tr('(หัวข้อนี้ตรวจอุปกรณ์ความปลอดภัย)')}</span>
      </label>
      {/* 📈 SPC อุปกรณ์ (26/11 · utils/equipSpc.js) — ข้อตัวเลขขึ้นกราฟอัตโนมัติ · ปิดได้สำหรับตัวนับ/ข้อที่ไม่ใช่ค่ากระบวนการ */}
      {(cp.type === 'variable' || cp.type === 'measure') && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text2)', marginBottom: 10, cursor: 'pointer' }}>
          <input type="checkbox" checked={cp.spc_enabled !== false} onChange={e => onChange({ spc_enabled: e.target.checked })} />
          {tr('ขึ้นกราฟ SPC (ปิดถ้าข้อนี้เป็นตัวนับ เช่น รอบการใช้งาน)')}
        </label>
      )}
      {/* 🗓️ รอบตรวจรายหัวข้อ — เฉพาะใบของทีม AM (26/11 · utils/amCheckFreq.js) · ใบ PM ของช่างตามรอบแผนทั้งใบ ไม่มีช่องนี้ */}
      {isAm && (
        <div style={{ marginBottom: 10 }}>
          <label style={S.label}>{tr('รอบตรวจ (AM)')}</label>
          <div style={S.freqBtns}>
            {AM_FREQS.map(f => (
              <button key={f} type="button" onClick={() => onChange({ am_check_freq: f })} style={S.freqBtn(amFreqOf(cp) === f)}
                title={tr(AM_FREQ_META[f].short)}>{tr(AM_FREQ_META[f].label)}</button>
            ))}
          </div>
          {/* 🔧 ผู้ตรวจ (01/12 · utils/amChecker.js) — ข้อช่างไม่อยู่ในใบพนักงาน · ช่างบันทึกที่ Daily Checker แท็บ "งานช่าง AM" */}
          <label style={{ ...S.label, marginTop: 8 }}>{tr('ผู้ตรวจ (AM)')}</label>
          <div style={S.freqBtns}>
            {AM_CHECKERS.map(k => (
              <button key={k} type="button" onClick={() => onChange({ am_checker: k })} style={S.freqBtn(amCheckerOf(cp) === k)}
                title={k === 'tech' ? tr('ช่างของฝ่ายผลิตตรวจ — ไม่อยู่ในใบพนักงาน · บันทึกที่แท็บ "งานช่าง AM" (บัตรต้องเป็นช่าง)') : tr('พนักงานตรวจในใบ AM ปกติ')}>
                <Icon glyph={AM_CHECKER_META[k].icon} size="1em" /> {tr(AM_CHECKER_META[k].label)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, marginBottom: (isVar || cp.type === 'measure') ? 10 : 0, flexWrap: 'wrap' }}>
        {['variable', 'measure', 'attribute', 'note'].map(t => {
          const colors = { variable: 'var(--blue)', measure: 'var(--green)', attribute: '#9b8de8', note: '#f59a3f' }
          const lbl = { variable: 'Variable', measure: 'ค่าวัด', attribute: '✅ OK/NG', note: 'Note' }
          return (
            <button key={t} onClick={() => onChange(t === 'variable' ? { type: t } : { type: t, calc: null })} style={S.typeBtn(cp.type === t, colors[t])}>{lbl[t]}</button>
          )
        })}
      </div>

      {cp.type === 'measure' && (() => {
        /* ⚠️ โหมดต้องอ่านจาก state (_mmode) ห้าม derive จาก lsl/usl (บั๊กเดิม 2026-08-11):
           ตอนเริ่ม lsl/usl ว่างทั้งคู่ → derive ได้ 'gte' เสมอ → กด "≤ สูงสุด" หรือ "ช่วง min–max"
           แล้ว mMode ไม่ขยับ (ดูเหมือนปุ่มกดไม่ติด) · ซ้ำร้าย โหมด gte ซ่อนช่อง usl อยู่
           = ไม่มีทางกรอก usl ได้เลย → ล็อกตายอยู่โหมดเดียวตลอดกาล */
        const mMode = cp._mmode || ((cp.lsl !== '' && cp.lsl != null && cp.usl !== '' && cp.usl != null) ? 'between'
          : ((cp.usl !== '' && cp.usl != null) ? 'lte' : 'gte'))
        // เปลี่ยนโหมด = ล้างเฉพาะช่องที่โหมดใหม่ไม่ใช้ (กันค่าค้างแล้วบันทึกเกณฑ์ที่ไม่ได้ตั้งใจ)
        const setMode = m => onChange({ _mmode: m, ...(m === 'gte' ? { usl: '' } : m === 'lte' ? { lsl: '' } : {}) })
        const modeBtn = (m, t) => (
          <button key={m} onClick={() => setMode(m)} style={{ flex: 1, padding: '5px 0', borderRadius: 'var(--r-md)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
            border: `1.5px solid ${mMode === m ? 'var(--green)' : 'var(--border)'}`, background: mMode === m ? 'var(--green-dim)' : 'var(--bg3)', color: mMode === m ? 'var(--green)' : 'var(--muted)' }}>{t}</button>
        )
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6 }}>{modeBtn('gte', tr("≥ ต่ำสุด"))}{modeBtn('lte', tr("≤ สูงสุด"))}{modeBtn('between', tr("ช่วง min–max"))}</div>
            <div className="mgrid" style={S.inputRow}>
              {mMode !== 'lte' && <div><label style={{ ...S.label, color: 'var(--green)' }}>{mMode === 'between' ? tr('ค่าต่ำสุด (min)') : tr('ค่าต่ำสุด (≥)')}</label><input type="number" value={cp.lsl} onChange={e => onChange({ lsl: e.target.value })} placeholder="0.45" /></div>}
              {mMode !== 'gte' && <div><label style={{ ...S.label, color: 'var(--green)' }}>{mMode === 'between' ? tr('ค่าสูงสุด (max)') : tr('ค่าสูงสุด (≤)')}</label><input type="number" value={cp.usl} onChange={e => onChange({ usl: e.target.value })} placeholder="—" /></div>}
              <div><label style={S.label}>{tr('หน่วย')}</label><input value={cp.unit} onChange={e => onChange({ unit: e.target.value })} placeholder="Mpa" /></div>
            </div>
            <p style={{ fontSize: 11, color: 'var(--muted)', margin: 0 }}>{tr('อ่านค่าครั้งเดียว → ระบบเทียบเกณฑ์ ขึ้น OK/NG ให้อัตโนมัติ')}</p>
          </div>
        )
      })()}

      {/* 🧮 จุดคำนวณ (A − B) — ช่องกลางเดียวกับ QA · ตอนตรวจคิดผลต่างรายครั้ง ①②③ ให้เอง */}
      {isVar && <CalcFormulaField calc={cp.calc} onChange={calc => onChange({ calc })} options={calcOptions} problems={calcIssues} />}
      {isVar && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--muted)', marginRight: 4, textTransform: 'uppercase' }}>Axis</span>
            {/* 📏 XY (15/12 · utils/cpReadings.js) = ข้อเดียววัด 2 แกน X,Y → ตัดสินที่ค่าเฉลี่ย (ไกด์กลม) · X/Y เดี่ยว = ป้ายแกนแบบเดิม */}
            {[null, 'X', 'Y', AXIS_XY].map(a => (
              <button key={String(a)} onClick={() => onChange({ axis: a })}
                title={a === AXIS_XY ? tr('วัด 2 แกน X และ Y ในข้อเดียว แล้วตัดสินผ่าน/ไม่ผ่านที่ค่าเฉลี่ย') : undefined} style={{
                padding: '3px 10px', borderRadius: 'var(--r-md)', fontSize: 11, fontWeight: 700, cursor: 'pointer',
                border: `1.5px solid ${cp.axis === a ? 'var(--accent)' : 'var(--border)'}`,
                background: cp.axis === a ? 'var(--accent-dim)' : 'var(--bg3)',
                color: cp.axis === a ? 'var(--accent)' : 'var(--muted)',
              }}>{a === null ? '—' : a === AXIS_XY ? tr('X,Y เฉลี่ย') : a}</button>
            ))}
          </div>
          {isXyCp(cp) && <p style={{ fontSize: 11, color: 'var(--muted)', margin: 0 }}>{tr('ตอนตรวจกรอก 2 ช่อง X และ Y → ระบบเฉลี่ยแล้วเทียบ LSL/USL ให้')}</p>}
          <div className="mgrid" style={S.inputRow}>
            <div><label style={S.label}>Nominal</label><input type="number" value={cp.nominal} onChange={e => onChange({ nominal: e.target.value })} placeholder="0" /></div>
            <div><label style={S.label}>Unit</label><input value={cp.unit} onChange={e => onChange({ unit: e.target.value })} placeholder="mm" /></div>
          </div>
          <div className="mgrid" style={S.inputRow}>
            <div><label style={{ ...S.label, color: 'var(--red)' }}>LSL</label><input type="number" value={cp.lsl} onChange={e => onChange({ lsl: e.target.value })} placeholder="—" /></div>
            <div><label style={{ ...S.label, color: 'var(--red)' }}>USL</label><input type="number" value={cp.usl} onChange={e => onChange({ usl: e.target.value })} placeholder="—" /></div>
          </div>
          <div className="mgrid" style={S.inputRow}>
            <div><label style={{ ...S.label, color: 'var(--amber)' }}>LCL</label><input type="number" value={cp.lcl} onChange={e => onChange({ lcl: e.target.value })} placeholder="—" /></div>
            <div><label style={{ ...S.label, color: 'var(--amber)' }}>UCL</label><input type="number" value={cp.ucl} onChange={e => onChange({ ucl: e.target.value })} placeholder="—" /></div>
          </div>
        </div>
      )}

      {!isVar && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 2 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <span style={{ padding: '3px 10px', borderRadius: 'var(--r-md)', background: 'var(--accent-dim)', color: 'var(--accent)', fontSize: 11, fontWeight: 700, border: '1px solid var(--accent)' }}>OK</span>
            <span style={{ padding: '3px 10px', borderRadius: 'var(--r-md)', background: 'var(--red-dim)', color: 'var(--red)', fontSize: 11, fontWeight: 700, border: '1px solid var(--red-line)' }}>NG</span>
            {cp.type === 'note' && <span style={{ padding: '3px 10px', borderRadius: 'var(--r-md)', background: 'var(--bg3-surf)', color: 'var(--muted)', fontSize: 11, border: '1px solid var(--border)' }}>{tr('+ ข้อความ')}</span>}
          </div>
          <div>
            <label style={S.label}>{tr('เกณฑ์ตัดสิน (Standard) — ขึ้นบรรทัดใหม่ได้')}</label>
            <textarea rows={2} value={cp.description ?? ''} onChange={e => onChange({ description: e.target.value })}
              placeholder={tr("เช่น กดชิ้นงานแน่น ไม่หลวมคลอน\nไม่เกิดการรั่วซึมบริเวณซิล, Fitting")} />
          </div>
        </div>
      )}

    </PointCardShell>
  )
}
