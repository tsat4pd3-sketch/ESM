/**
 * ScanModal — ตัวสแกน QR/บาร์โค้ดกลางของระบบ (2026-08-03)
 *
 * ใช้ได้ทั้ง 2 แบบที่หน้างานมีจริง:
 *   1. 📷 กล้องมือถือ/แท็บเล็ต — Android ใช้ `BarcodeDetector` ที่ติดมากับ Chrome (ฟรี ไม่ต้องโหลด lib)
 *      เครื่องที่ไม่มี (iPhone/Safari) fallback ไป `jsqr` ที่ **โหลดแบบ lazy เฉพาะตอนเปิดกล้อง**
 *      → bundle หลักไม่บวม (กฎเดียวกับ GestureCam)
 *   2. 🔫 เครื่องยิงบาร์โค้ด (keyboard-wedge) — ช่องกรอกโฟกัสรออยู่เสมอ ยิงแล้วต่อ Enter เอง
 *      (pattern เดียวกับ modal สแกนเปิด/ปิดใบผลิตใน DailyReport ที่ใช้จริงมาแล้ว)
 *      พิมพ์มือก็ได้ — เผื่อป้ายเลอะ/สแกนไม่ติด งานต้องเดินต่อได้เสมอ
 *
 * ผลลัพธ์ส่งกลับผ่าน onScan(parsed) โดย parsed มาจาก parseQrPayload()
 * หน้าเรียกเป็นคนตัดสินว่า resolve เป็นอะไร (resolveMachine/resolveJig/resolveProduct)
 *
 * 📐 หน้าตา (01/01/2570 · user "ทำไม scan ไม่เอา UI STD มาใช้"): กรอบ = `<Modal>` กลาง 560px · จอกล้อง = `.scan-box` ตาม STD §13 · ปุ่ม 44px
 * กติกา UI: modal มีช่องกรอก → ห้ามปิดจาก backdrop (UI-CONVENTIONS §5) · zIndex ≥ 2000 (§7)
 * ความเป็นส่วนตัว: ภาพจากกล้องประมวลผลในเครื่องล้วน ไม่ส่งออกที่ไหน (เหมือน GestureCam)
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { parseQrPayload } from '../utils/qrCode';
import useIsMobile from '../utils/useIsMobile';

import { tr } from '../utils/i18n';
import Icon from './Icon';
import Modal from './Modal';
import { storeBtn } from '../utils/storeUi';
const hasNativeDetector = () => typeof window !== 'undefined' && 'BarcodeDetector' in window;

export default function ScanModal({
  title = 'สแกน QR / บาร์โค้ด',
  hint = tr("ส่องกล้องที่ป้าย QR หรือยิงด้วยเครื่องสแกน"),
  footer = null,   // ของที่หน้าอยากโชว์ใต้ผลสแกน (เช่น ตัวนับ "เช็คแล้ว 12/20 คน")
  onScan,          // (parsed) => void | string | { ok } — string = ข้อความ error (เช่น "ไม่พบเครื่องนี้") · { ok } = ข้อความสำเร็จของหน้าเอง
  onClose,
  closeOnHit = true,
}) {
  const [typed, setTyped] = useState('');
  const [camOn, setCamOn] = useState(false);
  const [camErr, setCamErr] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [okMsg, setOkMsg] = useState('');
  const [busy, setBusy] = useState(false);   // รอผลจาก onScan ที่เขียน DB (ดูคอมเมนต์ที่ emit)
  /* 📱 handheld (2026-10-20): ช่องรอสแกนไม่เด้งคีย์บอร์ดบนจอ (`inputMode="none"`) — คีย์บอร์ดกินจอ 360×640 ไปครึ่งหนึ่ง
     ทั้งที่เครื่องมีหัวสแกนในตัว · ป้ายเลอะ/สแกนไม่ติด → แตะ "⌨️ พิมพ์เอง" เปิดคีย์บอร์ด · จอคอมไม่เปลี่ยน */
  const isMobile = useIsMobile();
  const [kbd, setKbd] = useState(false);

  const inputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const busyRef = useRef(false);      // กันยิงซ้ำระหว่างกำลังประมวลผลเฟรมเดียวกัน
  const lastHitRef = useRef({ raw: '', at: 0 });

  /* ── ส่งผลลัพธ์ให้หน้าที่เรียก ──
     🔴 `onScan` เป็น async ได้ (หน้าที่เขียน DB ทันทีตอนสแกน เช่น เช็คชื่อด้วยบัตร) ⇒ **ต้อง await**
     ไม่ await = ได้ Promise กลับมา ซึ่งไม่ใช่ string และไม่มี `.ok` ⇒ ขึ้นเขียวทันทีก่อนรู้ผลจริง
     = ยิงบัตรแล้วจอบอกสำเร็จทั้งที่เขียนล้ม · ระหว่างรอขึ้น "⏳ กำลังบันทึก…" ห้ามปล่อยจอนิ่งเงียบ */
  const emit = useCallback(async (raw) => {
    const parsed = parseQrPayload(raw);
    if (!parsed) return;
    // กันสแกนซ้ำรัวจากเฟรมติดกัน (กล้องอ่านได้ ~10 ครั้ง/วินาที)
    const now = Date.now();
    if (parsed.raw === lastHitRef.current.raw && now - lastHitRef.current.at < 1500) return;
    lastHitRef.current = { raw: parsed.raw, at: now };

    let problem;
    try {
      const res = onScan?.(parsed);
      if (res && typeof res.then === 'function') { setErr(''); setOk(''); setOkMsg(''); setBusy(true); problem = await res; }
      else problem = res;
    } finally { setBusy(false); }
    if (typeof problem === 'string' && problem) {
      setErr(problem); setOk(''); setOkMsg('');
      if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
      /* 🔴 คลุมข้อความเดิมไว้ (27/10) — ไม่งั้นรหัสถัดไปจากเครื่องสแกนไป "ต่อท้าย" ตัวที่ไม่ผ่าน (NOPE999 + 61004 = อ่านผิดทุกใบต่อจากนั้น)
         คลุมแทนล้าง: คนพิมพ์มือยังแก้ตัวเดิมได้ · ยิงใหม่ = แทนที่ทั้งช่อง */
      setTimeout(() => inputRef.current?.select(), 0);
      return;
    }
    // คืน { ok: 'ข้อความ' } = สำเร็จพร้อมข้อความของหน้าเอง (เช่น "✓ สมชาย — มางาน") — ใช้กับโหมดสแกนต่อเนื่อง
    setErr(''); setOk(parsed.raw); setOkMsg(problem && typeof problem === 'object' && problem.ok ? String(problem.ok) : '');
    if (navigator.vibrate) navigator.vibrate(60);
    setTyped('');
    if (closeOnHit) onClose?.();
  }, [onScan, onClose, closeOnHit]);

  /* ── กล้อง ── */
  const stopCam = useCallback(() => {
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    setCamOn(false);
  }, []);

  const startCam = useCallback(async () => {
    setCamErr('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } }, audio: false,
      });
      streamRef.current = stream;
      setCamOn(true);
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();

      let detector = null;
      let jsQR = null;
      if (hasNativeDetector()) {
        // Android/Chrome — รองรับทั้ง QR และบาร์โค้ด 1D ที่มีติดเครื่องอยู่เดิม
        // eslint-disable-next-line no-undef
        detector = new BarcodeDetector({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'itf'] });
      } else {
        const mod = await import('jsqr');           // lazy — โหลดเฉพาะเครื่องที่ไม่มี BarcodeDetector
        jsQR = mod.default || mod;
      }

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      const tick = async () => {
        rafRef.current = requestAnimationFrame(tick);
        if (busyRef.current || !video.videoWidth) return;
        busyRef.current = true;
        try {
          if (detector) {
            const found = await detector.detect(video);
            if (found?.length) await emit(found[0].rawValue);
          } else if (jsQR) {
            const w = Math.min(video.videoWidth, 640);
            const h = Math.round(video.videoHeight * (w / video.videoWidth));
            canvas.width = w; canvas.height = h;
            ctx.drawImage(video, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            const res = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
            if (res?.data) await emit(res.data);
          }
        } catch { /* เฟรมนี้อ่านไม่ออก — เฟรมถัดไปว่ากันใหม่ */ }
        busyRef.current = false;
      };
      tick();
    } catch (e) {
      setCamErr(e?.name === 'NotAllowedError'
        ? 'ไม่ได้รับสิทธิ์ใช้กล้อง — กดอนุญาตกล้องในเบราว์เซอร์ หรือใช้เครื่องยิง/พิมพ์รหัสแทน'
        : 'เปิดกล้องไม่ได้ — ใช้เครื่องยิงบาร์โค้ดหรือพิมพ์รหัสแทนได้');
      setCamOn(false);
    }
  }, [emit]);

  // โฟกัสช่องกรอกไว้เสมอ (เครื่องยิงจะได้ยิงเข้าทันทีโดยไม่ต้องแตะจอ) + ปิดกล้องตอน unmount
  useEffect(() => {
    inputRef.current?.focus();
    return () => stopCam();
  }, [stopCam]);

  // Esc = ปิด (ไม่ใช่การคลิกพื้นหลัง — ยังกันข้อมูลหายตามกฎ §5)
  /* 10/12: ฟังที่ document แบบ capture + preventDefault — ScanModal มักเปิดซ้อนบน <Modal> (ฟอร์ม downtime/ของเสีย)
     ซึ่งฟัง Esc ที่ document ขาออก ⇒ ถ้าเราฟังทีหลัง (window ขาออก เดิม) Esc ครั้งเดียวปิด**ฟอร์มข้างใต้**ไปด้วย
     ข้อมูลที่กรอกหาย · ลำดับ: ConfirmHost (window capture) → ตัวนี้ → <Modal> (document bubble)
     · กล่องยืนยันเปิดค้างอยู่ (defaultPrevented) = ปล่อยให้กล่องยืนยันตอบอย่างเดียว ไม่ปิดตัวสแกน */
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      onClose?.();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const submitTyped = () => {
    const v = typed.trim();
    if (!v) return;
    emit(v);
    inputRef.current?.focus();
  };

  const note = (c) => ({ marginTop: 12, fontSize: 13.5, fontWeight: 700, color: `var(--${c})`, background: `var(--${c}-dim)`, border: `1px solid var(--${c}-line)`, borderRadius: 'var(--r-md)', padding: '9px 12px' });

  return (
    <Modal title={title} sub={hint} onClose={onClose} z={2400}>
      {/* กล้อง */}
      <div className={`scan-box${camOn ? ' is-on' : ''}`}>
        <video ref={videoRef} playsInline muted style={{ display: camOn ? 'block' : 'none' }} />
        <div className="scan-status">
          <span>{camOn ? tr('กล้องกำลังสแกน') : tr('กล้องปิดอยู่')}</span>
          <span>QR / Barcode</span>
        </div>
        <div className="scan-frame">
          {camOn ? <span className="scan-line" /> : <Icon glyph="🔳" size={44} />}
        </div>
      </div>
      <button type="button" onClick={camOn ? stopCam : startCam} style={storeBtn(camOn ? 'secondary' : 'primary', { width: '100%', marginTop: 10 })}>
        {camOn ? tr('ปิดกล้อง') : tr('เปิดกล้องสแกน')}
      </button>
      {camErr && <div style={note('amber')}>{camErr}</div>}

      {/* เครื่องยิง / พิมพ์เอง */}
      <div style={{ marginTop: 16 }}>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text2)' }}>
          {tr('ยิงด้วยเครื่องสแกน หรือพิมพ์รหัสเอง')}
        </label>
        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
          <input
            ref={inputRef}
            value={typed}
            onChange={e => {
              const v = e.target.value;
              // เครื่องยิงต่อท้ายด้วย \n — เจอเมื่อไหร่ = ยิงจบ ส่งเลย (ไม่ต้องรอกดปุ่ม)
              if (/[\r\n]/.test(v)) { setTyped(''); emit(v); return; }
              setTyped(v);
            }}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submitTyped(); } }}
            placeholder={isMobile && !kbd ? tr('กดปุ่มสแกนข้างเครื่องได้เลย') : tr('เช่น RB-104 หรือ ESM:M:…')}
            inputMode={isMobile && !kbd ? 'none' : undefined}
            style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '9px 12px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: isMobile ? 16 : 14 }}
          />
          {isMobile && !kbd && (
            <button type="button" onClick={() => { inputRef.current?.blur(); setKbd(true); setTimeout(() => inputRef.current?.focus(), 30); }}
              style={storeBtn('secondary', { padding: '10px 12px', flexShrink: 0 })}>
              {tr('พิมพ์เอง')}
            </button>
          )}
          <button type="button" onClick={submitTyped} style={storeBtn(camOn ? 'primary' : 'secondary', { flexShrink: 0 })}>
            {tr('ตกลง')}
          </button>
        </div>
      </div>

      {busy && <div style={note('amber')}>{tr('⏳ กำลังบันทึก…')}</div>}
      {!busy && err && <div style={note('red')}>✕ {err}</div>}
      {footer}
      {ok && !err && !busy && (okMsg
        ? <div style={{ ...note('green'), fontSize: 15, fontWeight: 800 }}>{okMsg}</div>
        : <div style={note('green')}>{tr('✓ อ่านได้:')} <span style={{ fontFamily: 'monospace' }}>{ok}</span></div>)}
    </Modal>
  );
}
