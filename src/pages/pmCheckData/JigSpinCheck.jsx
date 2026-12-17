/* 📦 JigSpinCheck ของหน้า /pm-check (แยกจาก `src/pages/PMCheckData.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับมุมมองอยู่ที่ไฟล์เดิม */
import { useState, useEffect, useRef } from 'react';
import { getSpcStatus } from '../../lib/spc';
import { categoryColor } from '../../lib/pmTaxonomy';
import PointZoom from '../../components/inspect/PointZoom';
import useImgBox from '../../utils/useImgBox';
import CalloutPin from '../../components/CalloutPin';
import { tr } from '../../utils/i18n';
import { SHIM_PIN_COLOR, getPublicUrl, measureStatus } from './shared';
import { cpReadingsAvg, cpReadingsFilled } from '../../utils/cpReadings';   // 📏 X,Y (15/12)
import Icon from '../../components/Icon';

// สีหมุด = สถานะการตรวจ (dynamic) — เขียวผ่าน / แดง NG / เหลืองเฝ้าระวัง / ยังไม่ตรวจ = สีหมวด
const PIN_STATUS_COLOR = { ok: '#3dd65c', ng: '#e05c4a', warning: '#f59a3f' }
/* 🔴 "ยังไม่ตรวจ" ต้องดูออกจาก "ตรวจแล้ว" ทันที (user 23/09) — เดิมใช้ **สีประเภทจุดตรวจ**
   ซึ่งตั้งเองได้ที่ทะเบียน ⇒ ประเภทที่ตั้งเป็นเขียวจะหน้าตาเหมือนจุดที่ตรวจผ่านแล้วเป๊ะ
   ⇒ ใช้สีกลาง + **วงโปร่งเส้นประ** (ต่างที่รูปทรงด้วย ไม่ใช่แค่สี) · ตรวจแล้ว = วงทึบ เขียว/แดง
   ประเภทจุดตรวจยังอ่านได้จากแถวรายการ/tooltip เหมือนเดิม */
const PIN_TODO_COLOR = '#9aa8b4'
function cpCheckStatus(cp, r) {
  if (!r) return null
  if (cp.type === 'variable') {
    if (!cpReadingsFilled(cp, r)) return null   // 📏 XY = 2 ช่อง (utils/cpReadings.js)
    const s = getSpcStatus(cpReadingsAvg(cp, r), cp)
    return s === 'fail' ? 'ng' : s === 'warning' ? 'warning' : 'ok'
  }
  if (cp.type === 'measure') {
    const s = measureStatus(r.mval, cp)
    return s === 'fail' ? 'ng' : s === 'pass' ? 'ok' : null
  }
  return r.attr === 'ok' ? 'ok' : r.attr === 'ng' ? 'ng' : null
}

// รูป JIG (รองรับ 360° spin หลายเฟรม) + pin จุดตรวจที่ sync กับ checklist:
//   • ลากซ้าย/ขวา (หรือกดจุดใต้ภาพ) เพื่อหมุนดูรอบเครื่อง — pin โชว์เฉพาะเฟรมที่วางไว้ (image_id)
//   • สีหมุด = สถานะตรวจจริง (OK/NG) · คลิกหมุด → เลื่อน+ไฮไลต์แถวเช็คของจุดนั้น (activeCpId)
// pin สเกล/clamp อิง "กล่องรูปจริง" หัก letterbox (docs/UI-CONVENTIONS.md §5.1)
export function JigSpinCheck({ frames, checkpoints, results, activeCpId, onPinClick, shimPins = [], onShimPinClick, maxH = 300, compact = false }) {
  const [frameIdx, setFrameIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [zoomCp, setZoomCp] = useState(null)   // จุดที่กำลังเปิดรูปซูม (มี image_path)
  // เปลี่ยนอุปกรณ์ = รีเซ็ตทุกอย่าง รวมรูปซูมที่ค้างอยู่ (ไม่งั้นค้างรูปของเครื่องก่อนหน้า)
  useEffect(() => { setFrameIdx(0); setPlaying(false); setZoomCp(null) }, [frames])
  const boxRef = useRef(null)
  const drag = useRef(null) // { startX, startIdx, moved }
  const spin = frames.length >= 2
  const cur = frames[frameIdx] || frames[0] || null

  // auto-play หมุนวนอัตโนมัติ (Task A) — หยุดเมื่อผู้ใช้ลากเอง / เลือกจุด
  useEffect(() => {
    if (!playing || !spin) return
    const t = setInterval(() => setFrameIdx(i => (i + 1) % frames.length), 650)
    return () => clearInterval(t)
  }, [playing, spin, frames.length])

  /* 🔍 รูปของ "จุดตรวจ" ขึ้นจอใหญ่  (2026-11-10 · feedback หน้างาน)
     เดิมรูปเล็กในช่องรายการเป็นทางเดียวที่จะเห็นรูปของจุดนั้น (ต้องกดเปิด overlay)
     และรูปใหญ่ **ค้างอยู่ที่เฟรมแรกของเครื่องเสมอ** เมื่อจุดนั้นยังไม่ได้ปักหมุด
     (เอฟเฟกต์ด้านล่าง return ทิ้งเมื่อ `x_pos == null`) ⇒ เลือกข้อไหนรูปก็ไม่เปลี่ยน
     🔴 **ห้ามวาดหมุดทับรูปของจุดตรวจ** — พิกัดหมุดเป็น % ของ "รูปเครื่อง" คนละรูปกัน
        (กฎ §5.1 UI-CONVENTIONS: balloon ต้องผูกกับรูปที่มันถูกวาง `image_id`) */
  const activeCp = checkpoints.find(c => c.id === activeCpId) || null
  const cpPhotoUrl = activeCp?.image_path ? getPublicUrl(activeCp.image_path) : null
  const cpPinned = activeCp?.x_pos != null && activeCp?.y_pos != null
  const [showCpPhoto, setShowCpPhoto] = useState(false)
  /* ปักหมุดแล้ว = โชว์รูปเครื่องก่อน (ได้เห็นว่าจุดอยู่ตรงไหน) · ยังไม่ปัก = โชว์รูปของจุดเลย
     (ไม่งั้นรูปใหญ่ไม่มีอะไรเกี่ยวกับข้อที่กำลังตรวจ) · ไม่มีรูปของจุด = รูปเครื่องเหมือนเดิม */
  useEffect(() => { setShowCpPhoto(!!cpPhotoUrl && !cpPinned) }, [activeCpId, cpPhotoUrl, cpPinned])
  const onCpPhoto = !!(showCpPhoto && cpPhotoUrl)
  const shownUrl = onCpPhoto ? cpPhotoUrl : cur?.url

  const { imgRef, imgBox, recalc } = useImgBox([shownUrl])
  useEffect(() => { frames.forEach(f => { if (f.url) { const im = new Image(); im.src = f.url } }) }, [frames])

  const firstId0 = frames[0]?.id
  // เลือกจุดจาก checklist → ถ้าเป็น spin ให้หมุนไปเฟรมที่จุดนั้นถูกวางไว้อัตโนมัติ
  useEffect(() => {
    if (!activeCpId) return
    const c = checkpoints.find(x => x.id === activeCpId)
    if (!c || c.x_pos == null) return
    const idx = frames.findIndex(f => f.id === (c.image_id ?? firstId0))
    if (idx >= 0) setFrameIdx(idx)
  }, [activeCpId]) // eslint-disable-line react-hooks/exhaustive-deps

  // สูตร balloon ต้องเท่ากับ PMSetup/SpinAnnotator เป๊ะ (docs §5.1 — WYSIWYG จอวางกับจอตรวจ)
  const PK = Math.round(Math.max(20, Math.min(36, (imgBox?.rw || 500) * 0.04)))
  const pkFont = Math.max(11, Math.round(PK * 0.42))
  const padX = imgBox ? (PK * 0.7 / imgBox.rw) * 100 : 0
  const padTop = imgBox ? ((PK + 4) / imgBox.rh) * 100 : 0
  const clampPct = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
  const cpIndex = {}; checkpoints.forEach((c, i) => { cpIndex[c.id] = i })
  const firstId = frames[0]?.id
  // pin ของเฟรมปัจจุบัน (image_id ว่าง = ผูกเฟรมแรก ตาม backfill)
  const framePins = checkpoints.filter(c => c.x_pos != null && c.y_pos != null && ((c.image_id ?? firstId) === cur?.id))
  // หมุดจุดชิม (ม่วง) ของเฟรมนี้ — ตำแหน่งมาจาก pointPin() (ของตัวเอง หรือยืมจากจุดตรวจ PM ที่ผูกไว้)
  const frameShimPins = shimPins.filter(sp => (sp.pin.imageId ?? firstId) === cur?.id)

  const pointerDown = (e) => {
    if (!spin || onCpPhoto) return      // กำลังดูรูปของจุดตรวจ — ลากแล้วหมุนเฟรมที่มองไม่เห็นอยู่ = งง
    setPlaying(false) // ผู้ใช้ลากเอง → หยุด auto-play
    drag.current = { startX: e.clientX, startIdx: frameIdx, moved: false }
    const move = (ev) => {
      if (!drag.current) return
      const dx = ev.clientX - drag.current.startX
      if (Math.abs(dx) > 3) drag.current.moved = true
      const w = boxRef.current?.clientWidth || 300
      const step = Math.round((dx / w) * frames.length)
      let idx = (drag.current.startIdx - step) % frames.length
      if (idx < 0) idx += frames.length
      setFrameIdx(idx)
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setTimeout(() => { drag.current = null }, 0) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  return (
    <div style={{ marginBottom: compact ? 0 : 16 }}>
      {/* container หุ้มรูปพอดี (fit-content) กึ่งกลาง — รูปแนวตั้ง (ถ่ายจากมือถือ) ไม่มีแถบเทาข้างเสียพื้นที่
         รูปสูงได้ถึง min(maxH, 76vh) เพื่อใช้พื้นที่แนวตั้งเต็ม โดยเฉพาะมือถือ (2026-07-24)
         ⚠️ `compact` = โหมดแถบติดบนจอแคบ — รูปเตี้ยลงและตัดบรรทัดอธิบายออก เพื่อไม่ให้กินจอ
            เกินครึ่ง (ที่เหลือต้องเป็นของรายการตรวจ) · คำอธิบายเดิมยังอยู่ครบในโหมดปกติ */}
      <div ref={boxRef} onPointerDown={pointerDown}
        style={{ position: 'relative', userSelect: 'none', touchAction: 'none', borderRadius: 'var(--r-md)', overflow: 'hidden', border: '1px solid var(--border)', cursor: spin ? 'grab' : 'default', width: 'fit-content', maxWidth: '100%', margin: '0 auto', background: 'var(--bg2-surf)' }}>
        <img ref={imgRef} src={shownUrl} alt="" draggable={false} onLoad={recalc} style={{ display: 'block', maxWidth: '100%', maxHeight: `min(${maxH}px, 76vh)`, objectFit: 'contain', background: 'var(--bg2)' }} />
        {/* ป้ายบอกว่ากำลังดูรูปอะไรอยู่ + ทางกลับ — ไม่งั้นคนแยกไม่ออกว่ารูปนี้ของเครื่องหรือของจุด */}
        {onCpPhoto && (
          <div style={{ position: 'absolute', left: 8, top: 8, display: 'flex', gap: 6, alignItems: 'center', zIndex: 3 }}>
            <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 999,
                           background: 'var(--accent)', color: 'var(--accent-ink)' }}>
              <Icon glyph="🔍" size="1em" /> {tr("รูปของข้อ")} {(cpIndex[activeCp.id] ?? 0) + 1}
            </span>
            {frames.length > 0 && (
              <button type="button" onPointerDown={e => e.stopPropagation()} onClick={() => setShowCpPhoto(false)}
                style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 999, cursor: 'pointer',
                         border: '1px solid var(--border2)', background: 'var(--card)', color: 'var(--text2)' }}>
                {tr('ดูรูปเครื่อง')}
              </button>
            )}
          </div>
        )}
        {!onCpPhoto && cpPhotoUrl && (
          <button type="button" onPointerDown={e => e.stopPropagation()} onClick={() => setShowCpPhoto(true)}
            style={{ position: 'absolute', left: 8, top: 8, zIndex: 3, fontSize: 11, fontWeight: 700, padding: '3px 9px',
                     borderRadius: 999, cursor: 'pointer', border: '1px solid var(--accent)',
                     background: 'var(--card)', color: 'var(--accent)' }}>
            {<><Icon glyph="🔍" size="1em" /> {tr('ดูรูปของข้อ')}</>} {(cpIndex[activeCp.id] ?? 0) + 1}
          </button>
        )}
        {/* layer = กล่องรูปจริง (หัก letterbox) — pin ใช้ % ของ layer นี้
            🔴 ตอนโชว์รูปของจุดตรวจ ห้ามวาดหมุด (พิกัดเป็นของรูปเครื่อง คนละรูป) */}
        {imgBox && !onCpPhoto && (
          <div style={{ position: 'absolute', left: imgBox.ox, top: imgBox.oy, width: imgBox.rw, height: imgBox.rh, pointerEvents: 'none' }}>
            {framePins.map(c => {
              const st = cpCheckStatus(c, results[c.id])
              const col = st ? PIN_STATUS_COLOR[st] : PIN_TODO_COLOR
              const active = c.id === activeCpId
              return (
                <CalloutPin key={c.id} xPct={c.x_pos * 100} yPct={c.y_pos * 100} layerW={imgBox.rw} layerH={imgBox.rh} size={PK}
                  offX={c.label_dx} offY={c.label_dy}
                  label={cpIndex[c.id] + 1} color={col} selected={active} hollow={!st}
                  badge={c.image_path ? '' : null}
                  title={`${cpIndex[c.id] + 1}. ${c.name} — ${st ? st.toUpperCase() : tr('ยังไม่ตรวจ')}${c.image_path ? tr(' · แตะเพื่อดูรูปซูมจุดนี้') : ''}`}
                  onClick={e => {
                    e.stopPropagation()
                    onPinClick?.(c.id)
                    // 🔍 มีรูปเจาะจุด → เปิดซูมทันที (ตอบ feedback: รูปมุมแคบต้องรู้ว่าอยู่ตรงไหนของเครื่อง
                    //    → ภาพรวมเป็นแผนที่ · แตะหมุด = ซูมเข้าไปดูจุดนั้นชัดๆ)
                    if (c.image_path) setZoomCp(c)
                  }} />
              )
            })}
            {frameShimPins.map(sp => (
              <CalloutPin key={`shim-${sp.point.id}`} xPct={sp.pin.x * 100} yPct={sp.pin.y * 100} layerW={imgBox.rw} layerH={imgBox.rh} size={PK}
                label={sp.point.point_no} color={SHIM_PIN_COLOR} selected={false} hollow={!sp.done}
                title={`${tr("จุดชิม")} ${sp.point.point_no}${sp.point.name ? ` · ${sp.point.name}` : ''} — ${sp.done ? tr('กรอกค่าแล้ว') : tr('ยังไม่วัด')}${sp.point.current_shim_mm != null ? ` · ${tr("ชิมรวม")} ${sp.point.current_shim_mm} mm` : ''}`}
                onClick={e => { e.stopPropagation(); onShimPinClick?.(sp.point.id) }} />
            ))}
          </div>
        )}
      </div>
      {/* 🔴 แถบคุมรูปต้องอยู่ **ใต้รูป ไม่ทับรูป** (user 23/09 "ไม่บังรูปได้มั้ย")
          เดิมวางทับบนรูป 3 จุด (▶ หมุนเอง · 3/7 · ป้าย "ลากซ้าย/ขวา") — บนมือถือรูปเล็กอยู่แล้ว
          ป้ายพวกนี้กินพื้นที่รูปไปเกือบครึ่ง แล้วบังจุดที่ต้องตรวจพอดี (จุดตรวจอยู่กลางรูปบ่อย) */}
      {spin && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', marginTop: compact ? 6 : 8 }}>
          <button onClick={e => { e.stopPropagation(); setShowCpPhoto(false); setPlaying(p => !p) }} title={playing ? tr('หยุดหมุน') : tr('หมุนอัตโนมัติ')}
            style={{ background: 'var(--bg3-surf)', color: 'var(--text2)', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', padding: '3px 11px', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
            {playing ? tr('หยุด') : tr('หมุนเอง')}
          </button>
          <div style={{ display: 'flex', gap: 5 }}>
            {frames.map((f, i) => (
              <button key={f.id} onClick={() => { setShowCpPhoto(false); setFrameIdx(i) }} title={`${tr("เฟรม")} ${i + 1}`}
                style={{ width: 10, height: 10, borderRadius: '50%', border: 'none', cursor: 'pointer', padding: 0, background: i === frameIdx ? 'var(--accent)' : 'var(--border2)' }} />
            ))}
          </div>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>
            {onCpPhoto
              ? tr("กำลังดูรูปของข้อที่เลือก — กดจุดด้านบนเพื่อกลับไปรูปเครื่อง")
              : `${frameIdx + 1}/${frames.length} · ${tr("ลากซ้าย-ขวาบนรูปเพื่อหมุน")}`}
          </span>
        </div>
      )}
      {/* 🔑 คำอธิบายสัญลักษณ์ — หมุดต่างกันที่ "ทรง + สี" ต้องบอกบนจอ ไม่งั้นคนเดาเอาเอง */}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 6, fontSize: 11, color: 'var(--muted)' }}>
        {[{ c: PIN_TODO_COLOR, hollow: true, t: 'ยังไม่ตรวจ' },
          { c: PIN_STATUS_COLOR.ok, hollow: false, t: 'ตรวจแล้ว ปกติ' },
          { c: PIN_STATUS_COLOR.ng, hollow: false, t: 'ตรวจแล้ว ผิดปกติ' }].map(x => (
          <span key={x.t} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 13, height: 13, borderRadius: '50%',
              background: x.hollow ? 'rgba(12,18,15,0.82)' : x.c,
              border: x.hollow ? `2px dashed ${x.c}` : '2px solid #fff' }} />
            {x.t}
          </span>
        ))}
      </div>
      {/* บอกให้รู้ว่าหมุดที่มี 🔍 กดดูรูปซูมได้ — ไม่งั้นไม่มีใครรู้ว่ากดได้ */}
      {!compact && framePins.some(c => c.image_path) && (
        <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginTop: 6 }}>
          {tr("หมุดที่มีสัญลักษณ์แว่นขยาย = แตะเพื่อดูรูปซูมของจุดนั้น")}
        </div>
      )}
      {zoomCp && <CpZoom cp={zoomCp} idx={cpIndex[zoomCp.id]} onClose={() => setZoomCp(null)} />}
    </div>
  )
}

/* 🔍 รูปซูม/รูปย่อของจุดตรวจ = ของกลาง `components/inspect/PointZoom` (ใช้ร่วมกับจอตรวจ QA · 15/10) */
function CpZoom({ cp, idx, onClose }) {
  return <PointZoom url={getPublicUrl(cp.image_path)} label={(idx ?? 0) + 1} color={categoryColor(cp.category)}
    name={cp.name} description={cp.description} onClose={onClose} />
}
