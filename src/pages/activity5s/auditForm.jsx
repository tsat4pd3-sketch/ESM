/* ══ ♻️ 5S → Edit Data → ฟอร์มใบตรวจ (29/11 · loop smf01 · ยกจากเว็บเดิม) ══════════════════════════════════════
   ประเภท (Self / Committee) → พื้นที่ → วันที่ตรวจ → ทีม (Committee: A–I) → ผู้ตรวจ (เลือกจากทีมของปี) → ให้คะแนน 25 ข้อ แยก ส1–ส5
   · คะแนน 1–5 ต่อข้อ · รวม / % (เต็ม 100%) / ผล คิดสด (`scoreSummary` · เกณฑ์ pass_self / pass_committee ของปี) · ครบทุกข้อจึงบันทึกได้
   · ผู้รับตรวจ = เจ้าของพื้นที่ (ตั้งที่ Setting → ทีม) · Committee ผูกแผนตรวจของพื้นที่/ทีม/เดือนนั้นให้เอง
   · บันทึก: ใบใหม่ = เลขที่ต่อจากเลขสูงสุดของวันนั้น · แก้ไข = อัปเดตหัวใบ + ลบคะแนนเดิมแล้วใส่ใหม่ (ลบล้ม = หยุด)
   · 📸 05/12 (คำสั่ง user) ข้อที่ได้ ≤ 3 = **ต้องแนบรูปปัญหา 16:9 + พิมพ์อธิบาย** ไม่ครบ = บันทึกไม่ได้
     → เก็บเป็น Issue ใน `act02_issue` (1 แถวต่อ ใบ × ข้อ · `issue_no` = เลขใบ-เลขข้อ · status OPEN)
     · รูปครอป 16:9 ผ่าน `ImageCropModal` (1280px webp) → bucket `act-public` — **อัปรูปก่อนเขียน DB ใดๆ** (อัปล้ม = ไม่มีอะไรถูกบันทึก)
     · แก้ใบแล้วข้อกลับมา > 3 = ลบ Issue ที่ยัง OPEN ของข้อนั้น (Issue ที่เดินต่อแล้วเก็บไว้)
   · 📅 05/12 รอบ 2 (คำสั่ง user): ตรวจตามช่วงวันที่ในแผน — Self ต้องก่อนวันเริ่มรอบ · Committee ต้องอยู่ในช่วง + ทีมตรงแผน (`auditWindow`)
     นอกช่วง = บันทึกไม่ได้ + บอกช่วงที่ถูกต้อง · ผู้ประสานงาน 5S (role admin ในทีมปีนั้น) / ผู้ดูแลระบบ ติ๊ก "บันทึกนอกช่วงแผน" ได้ (ลงย้อนหลัง)
     · ใบเดิมที่ไม่ได้เปลี่ยนวันที่ ไม่ตรวจซ้ำ (ข้อมูลนำเข้าก่อนมีช่วงวันที่) */
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { UserContext } from '../../App';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import ImageCropModal from '../../components/ImageCropModal';
import Modal from '../../components/Modal';
import { AttachImage } from '../../components/ImageLightbox';
import { tr } from '../../utils/i18n';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { uploadOpts } from '../../utils/storageUpload';
import { AUDIT_TEAMS, S_GROUPS, S_GROUP_LABEL, isAuditorRole } from './labels';
import { stamp } from './sections';
import { auditPrefix, auditWindow, dueByNextPlan, issueState, nextAuditNo, planEnd, planRangeText, planStart, scoreSummary } from './dash.js';
import { ISSUE_COLS, IssueModal, StateChip, useIssueRights } from './issues5s';
import { getWorkDate } from '../../utils/workDate';
import Icon from '../../components/Icon';
import { DeleteButton } from '../../components/IconButton';
import BusyButton from '../../components/BusyButton';

const inp = { width: '100%', padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };
const lab = { fontSize: 12, color: 'var(--muted)', marginBottom: 4, display: 'block' };
const pad = (n) => String(n).padStart(2, '0');
const nowLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toLocal = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** คะแนนที่ต้องเปิด Issue (รูป + คำอธิบาย) */
export const ISSUE_MAX_SCORE = 3;
const ISSUE_BUCKET = 'act-public';
const isLow = (v) => v != null && v !== '' && Number(v) <= ISSUE_MAX_SCORE;
const photoOf = (iss) => iss?.preview || iss?.photo_before?.[0] || null;

/**
 * @param {{ year: number, edit: any|null, ctx: { areas: any[], checklist: any[], team: any[], plans: any[], pass: any, scoresOf: (id:string)=>Record<string,number>, issuesOf?: ()=>Record<string,any> }, onClose: ()=>void, onSaved: ()=>void }} p
 */
export function AuditForm({ year, edit, initialArea = '', onDelete = undefined, kind = null, rights: rightsIn = null, mustInclude = null, ctx, onClose, onSaved }) {
  const { role: appRole } = useContext(UserContext) || {};
  const [type, setType] = useState(edit?.audit_type || kind || 'SELF');
  const [area, setArea] = useState(edit?.act_area || initialArea || ctx.areas[0]?.act_area || '');
  const [at, setAt] = useState(edit ? toLocal(edit.audited_at) : nowLocal());
  const [team, setTeam] = useState(() => {
    if (edit?.team) return edit.team;
    const d = (edit ? toLocal(edit.audited_at) : nowLocal()).slice(0, 10);
    const a = edit?.act_area || initialArea || ctx.areas[0]?.act_area || '';
    const p = (ctx.plans || []).find(x => x.act_area === a && planStart(x) <= d && d <= planEnd(x));
    return p?.team || 'A';
  });
  const [auditors, setAuditors] = useState(() => new Set(edit?.auditors || []));
  /* ผู้ตรวจที่ได้รับแต่งตั้ง (ไม่ใช่คณะกรรมการ) ลงได้เฉพาะใบที่มีชื่อตัวเอง — ฐานปฏิเสธใบอื่น */
  const notMe = !!mustInclude && ![...auditors].some(c => String(c).trim().toUpperCase() === mustInclude);
  const [scores, setScores] = useState(() => (edit ? ctx.scoresOf(edit.act_audit) : {}));
  /* { [act_checklist]: { act_issue?, status?, description, photo_before?: string[], file?: File, preview?: string } } */
  const [issues, setIssues] = useState(() => ({ ...(ctx.issuesOf?.() || {}) }));
  const [cropFor, setCropFor] = useState(null);   // { id, file }
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const pickFor = useRef(null);
  const bodyRef = useRef(null);   // กล่องเนื้อหาที่เลื่อนได้ (ปุ่ม "ไปข้อ N ↓")
  /* 05/12 Issue ค้างของพื้นที่นี้ (จากใบตรวจก่อนหน้า) — ผู้ตรวจรอบนี้ยืนยัน/ตีกลับได้ระหว่างทำใบ (`IssueModal`) */
  const rightsOwn = useIssueRights(year);
  const rights = rightsIn || rightsOwn;
  /* 📅 ช่วงวันที่ตามแผน — ใบเดิมที่วันที่ไม่เปลี่ยน ไม่ตรวจ · ผู้ประสานงาน 5S / admin ข้ามได้ (ติ๊กเอง) */
  const day = at.slice(0, 10);
  const checkWin = !edit || day !== toLocal(edit.audited_at).slice(0, 10);
  const win = auditWindow({ type, plans: ctx.plans, area, team: type === 'COMMITTEE' ? team : undefined, day });
  const canOverride = !!rights.coordinator || appRole === 'admin';
  const [override, setOverride] = useState(false);
  const winBlock = checkWin && !win.ok && !override ? `${tr(win.msg)} — ${tr('ช่วงตามแผน')}: ${win.ranges || tr('ไม่มี')}` : '';
  /* Committee ใบใหม่: เปลี่ยนพื้นที่/วันที่/ประเภท แล้วตรงช่วงแผนของทีมเดียว = สลับทีมให้ตามแผน (เลือกเองได้อีก) */
  const syncTeam = (nType, nArea, nAt) => {
    if (edit || nType !== 'COMMITTEE') return;
    const d = String(nAt).slice(0, 10);
    const ts = [...new Set((ctx.plans || []).filter(p => p.act_area === nArea && planStart(p) <= d && d <= planEnd(p)).map(p => p.team))];
    if (ts.length === 1 && ts[0] !== team) { setTeam(ts[0]); setAuditors(new Set()); }
  };
  const [pend, setPend] = useState({ key: null, rows: [], err: '' });
  const [pendTick, setPendTick] = useState(0);
  const [pendOpen, setPendOpen] = useState(null);
  /* คืน object URL ของรูปตัวอย่างตอนปิดฟอร์ม */
  const issuesRef = useRef(issues);
  issuesRef.current = issues;
  useEffect(() => () => { Object.values(issuesRef.current).forEach(i => { if (i?.preview) URL.revokeObjectURL(i.preview); }); }, []);

  const areaRow = ctx.areas.find(a => a.act_area === area);
  const owners = ctx.team.filter(m => m.role === 'owner' && m.act_area === area);
  /* ผู้ตรวจที่เลือกได้: Self = เจ้าของพื้นที่ · Committee = ผู้ตรวจของทีมนั้น (+ คนที่เลือกไว้เดิม) */
  const candidates = useMemo(() => {
    const base = type === 'COMMITTEE' ? ctx.team.filter(m => isAuditorRole(m.role) && m.team === team) : owners;
    const seen = new Map(base.map(m => [m.employee_code, m.employee_name || '']));
    for (const c of auditors) if (!seen.has(c)) seen.set(c, ctx.team.find(m => m.employee_code === c)?.employee_name || '');
    return [...seen.entries()].map(([code, name]) => ({ code, name }));
  }, [type, team, owners, ctx.team, auditors]);
  const passPct = type === 'COMMITTEE'
    ? (ctx.pass[areaRow?.area_type]?.committee ?? ctx.pass.committee)
    : (ctx.pass[areaRow?.area_type]?.self ?? ctx.pass.self);
  const sum = scoreSummary(ctx.checklist, scores, passPct);
  const lowItems = ctx.checklist.filter(i => isLow(scores[i.act_checklist]));
  /* ข้อ ≤ 3 ที่ยังขาดรูป/คำอธิบาย */
  const missing = lowItems.filter(i => { const x = issues[i.act_checklist]; return !photoOf(x) || !String(x?.description || '').trim(); });
  const pendKey = `${area}|${edit?.act_audit || ''}|${pendTick}`;
  useEffect(() => {
    let alive = true;
    if (!area) return undefined;
    let qy = supabase.from('act02_issue').select(ISSUE_COLS).eq('act_area', area).in('status', ['OPEN', 'ON_PLAN', 'OVERDUE', 'WAIT_VERIFY']);
    if (edit?.act_audit) qy = qy.neq('act_audit', edit.act_audit);   // Issue ของใบนี้เองอยู่ในรายการข้อแล้ว
    qy.order('issue_no').limit(200).then(({ data, error }) => { if (alive) setPend({ key: pendKey, rows: data || [], err: error?.message || '' }); });
    return () => { alive = false; };
  }, [pendKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pendRows = pend.key === pendKey ? pend.rows : [];
  const pendWait = pendRows.filter(r => r.status === 'WAIT_VERIFY').length;
  const today = getWorkDate();
  /* ยังบันทึกไม่ได้เพราะอะไร — ปุ่มบันทึกปิดจนรายการนี้ว่าง (05/12 user "ต้องประเมินครบก่อนค่อยบันทึกได้") */
  const unscored = ctx.checklist.filter(i => !scores[i.act_checklist]);
  const blockers = [
    !area && tr('เลือกพื้นที่'),
    winBlock,
    !auditors.size && tr('เลือกผู้ตรวจอย่างน้อย 1 คน'),
    notMe && tr('ต้องมีชื่อคุณเป็นผู้ตรวจในใบนี้'),
    unscored.length > 0 && `${tr('ยังไม่ได้ประเมิน')} ${unscored.length} ${tr('ข้อ')}`,
    missing.length > 0 && `${tr('ยังขาดรูป/คำอธิบาย')} ${tr('ข้อ')} ${missing.map(i => i.item_no).join(', ')}`,
  ].filter(Boolean);
  /* ข้อถัดไปที่ต้องทำ (เรียงตามเลขข้อ) — ปุ่ม "ไปข้อ N ↓" เลื่อนไปหา */
  const todoIds = new Set([...unscored, ...missing].map(i => i.act_checklist));
  const nextTodo = ctx.checklist.find(i => todoIds.has(i.act_checklist)) || null;
  const jumpTo = (id) => bodyRef.current?.querySelector(`[data-item="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const toggle = (code) => setAuditors(s => { const n = new Set(s); if (n.has(code)) n.delete(code); else n.add(code); return n; });
  const patchIssue = (id, patch) => setIssues(s => ({ ...s, [id]: { ...(s[id] || {}), ...patch } }));
  const choosePhoto = (id) => { pickFor.current = id; fileRef.current?.click(); };
  const onCropped = (file) => {
    const id = cropFor?.id;
    setCropFor(null);
    if (!id || !file) return;
    const old = issues[id]?.preview;
    if (old) URL.revokeObjectURL(old);
    patchIssue(id, { file, preview: URL.createObjectURL(file) });
  };

  /** อัปรูปใหม่ทั้งหมดก่อน — คืน { [id]: url } หรือ null ถ้าล้ม (ยังไม่มีอะไรถูกเขียน) */
  const uploadPhotos = async () => {
    const urls = {};
    for (const i of lowItems) {
      const f = issues[i.act_checklist]?.file;
      if (!f) continue;
      const ext = f.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `5s/issue/${year}/${i.act_checklist}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await supabase.storage.from(ISSUE_BUCKET).upload(path, f, uploadOpts({ contentType: f.type }));
      if (error) { toast.error(`${tr('อัปโหลดรูปปัญหาไม่สำเร็จ')} (${tr('ข้อ')} ${i.item_no}): ${error.message}`); return null; }
      urls[i.act_checklist] = supabase.storage.from(ISSUE_BUCKET).getPublicUrl(path).data.publicUrl;
    }
    return urls;
  };

  /** Issue ของข้อ ≤ 3 — สร้าง/อัปเดต · ข้อที่ไม่ ≤ 3 แล้ว = ลบเฉพาะที่ยัง OPEN */
  const saveIssues = async (auditId, auditNo, urls) => {
    const day = at.slice(0, 10);
    for (const i of lowItems) {
      const x = issues[i.act_checklist] || {};
      const photo = urls[i.act_checklist] || x.photo_before?.[0];
      const row = {
        act_area: area, score: Number(scores[i.act_checklist]), description: String(x.description || '').trim(),
        photo_before: [photo], ...stamp(),
      };
      if (x.act_issue) {
        const r = await supabase.from('act02_issue').update(row).eq('act_issue', x.act_issue).select('act_issue');
        if (!checkWriteRows(r, `${tr('บันทึก Issue')} ${tr('ข้อ')} ${i.item_no}`)) return false;
      } else {
        const r = await supabase.from('act02_issue').insert([{
          ...row, act_audit: auditId, act_checklist: i.act_checklist, issue_no: `${auditNo}-${pad(i.item_no)}`,
          issue_date: day, status: 'OPEN',
          /* 05/12 ติดตามแก้ไข: กำหนดเสร็จ = วันก่อนสัปดาห์ตรวจรอบถัดไปตามแผน (ไม่มีแผน = null) · ผู้รับผิดชอบ = เจ้าของพื้นที่ปีนี้ */
          due_date: dueByNextPlan(ctx.duePlans || ctx.plans, area, day),
          responsible_code: owners.map(o => o.employee_code).filter(Boolean).join(',') || null,
        }]).select('act_issue');
        if (!checkWrite(r, `${tr('บันทึก Issue')} ${tr('ข้อ')} ${i.item_no}`)) return false;
      }
    }
    const lowSet = new Set(lowItems.map(i => i.act_checklist));
    const stale = Object.entries(issues).filter(([id, x]) => x?.act_issue && !lowSet.has(id) && (x.status || 'OPEN') === 'OPEN').map(([, x]) => x.act_issue);
    if (stale.length) {
      const r = await supabase.from('act02_issue').delete().in('act_issue', stale).select('act_issue');
      if (!checkWriteRows(r, tr('ลบ Issue ของข้อที่ไม่ต่ำแล้ว'))) return false;
    }
    return true;
  };

  const save = async () => {
    if (!area) { toast.error(tr('เลือกพื้นที่')); return; }
    if (!auditors.size) { toast.error(tr('เลือกผู้ตรวจอย่างน้อย 1 คน')); return; }
    if (notMe) { toast.error(tr('ต้องมีชื่อคุณเป็นผู้ตรวจในใบนี้')); return; }
    if (sum.done < sum.count) { toast.error(`${tr('ให้คะแนนยังไม่ครบ')} ${sum.done}/${sum.count} ${tr('ข้อ')}`); return; }
    if (missing.length) {
      toast.error(`${tr('ข้อที่ได้ ≤ 3 ต้องแนบรูปปัญหา 16:9 และพิมพ์อธิบาย')} — ${tr('ยังขาด')} ${tr('ข้อ')} ${missing.map(i => i.item_no).join(', ')}`);
      return;
    }
    if (winBlock) { toast.error(winBlock); return; }
    setBusy(true);
    const urls = await uploadPhotos();
    if (!urls) { setBusy(false); return; }
    const iso = new Date(at).toISOString();
    const month = Number(at.slice(5, 7));
    const plan = type === 'COMMITTEE'
      ? (win.ok && win.plan ? win.plan : ctx.plans.find(p => p.act_area === area && p.team === team && p.month === month))
      : null;
    const head = {
      year, audit_type: type, act_area: area, act_audit_plan: plan?.act_audit_plan || null, team: type === 'COMMITTEE' ? team : null,
      auditors: [...auditors], receivers: owners.map(o => o.employee_code), audited_at: iso,
      total_score: sum.total, percent_score: sum.percent, result: sum.result, status: 'COMPLETED', ...stamp(),
    };
    let id = edit?.act_audit;
    let auditNo = edit?.audit_no;
    if (edit) {
      const res = await supabase.from('act02_audit').update(head).eq('act_audit', id).select('act_audit');
      if (!checkWriteRows(res, tr('บันทึกใบตรวจ'))) { setBusy(false); return; }
      const del = await supabase.from('act02_audit_score').delete().eq('act_audit', id);
      if (!checkWrite(del, tr('ล้างคะแนนเดิม'))) { setBusy(false); return; }        // ลบล้ม = หยุด ห้ามใส่ซ้ำ
    } else {
      const prefix = auditPrefix(type, areaRow?.area_code || '', at);
      const ex = await supabase.from('act02_audit').select('audit_no').like('audit_no', `${prefix}%`);
      if (ex.error) { setBusy(false); toast.error(`${tr('อ่านเลขที่ใบตรวจไม่ได้')}: ${ex.error.message}`); return; }
      const res = await supabase.from('act02_audit').insert([{ ...head, audit_no: nextAuditNo(prefix, (ex.data || []).map(r => r.audit_no)) }]).select('act_audit, audit_no');
      if (!checkWrite(res, tr('บันทึกใบตรวจ'))) { setBusy(false); return; }
      id = res.data[0].act_audit;
      auditNo = res.data[0].audit_no;
    }
    const rows = ctx.checklist.map(i => ({ act_audit: id, act_checklist: i.act_checklist, score: Number(scores[i.act_checklist]) }));
    const sc = await supabase.from('act02_audit_score').insert(rows).select('act_checklist');
    if (!checkWrite(sc, tr('บันทึกคะแนน'))) { setBusy(false); return; }
    const okIssues = await saveIssues(id, auditNo, urls);
    setBusy(false);
    if (!okIssues) {
      toast.error(tr('ใบตรวจบันทึกแล้ว แต่ Issue ยังไม่ครบ — เปิดใบนี้ (แก้ไข) แล้วกดบันทึกอีกครั้ง'));
      onSaved();
      return;
    }
    toast.success(`${tr('บันทึกใบตรวจ')} ${areaRow?.area_code || ''} · ${sum.percent.toFixed(2)}%${lowItems.length ? ` · Issue ${lowItems.length} ${tr('ข้อ')}` : ''} ${tr('แล้ว')}`);
    onSaved();
  };

  return (
    /* 05/12 (user "เลื่อนแล้วฉากหลังทะลุ"): หัว · เนื้อหา (เลื่อนได้ส่วนเดียว) · แถบล่าง — <Modal> ตรึงหัว/ท้ายให้แล้ว
       busy || cropFor: ระหว่างครอปรูป (ImageCropModal ไม่มี Esc ของตัวเอง) ห้าม Esc/✕ ปิดใบตรวจทิ้ง */
    <Modal width={560} busy={busy || !!cropFor} onClose={onClose}
      title={<>{tr(edit ? 'แก้ไขใบตรวจ' : 'บันทึกใบตรวจ 5ส')} {edit ? <span style={{ fontFamily: 'monospace', fontSize: 13, color: 'var(--muted)' }}>{edit.audit_no}</span> : null}</>}
      footer={<>
        {/* แถบล่าง (footer ของ <Modal>) — ความคืบหน้า · ผลรวม · เหตุที่ยังบันทึกไม่ได้ · 05/12 user: "ต้องประเมินครบก่อนค่อยบันทึกได้" */}
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ height: 6, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' }} aria-hidden="true">
            <div style={{ width: `${sum.count ? (sum.done / sum.count) * 100 : 0}%`, height: '100%', background: sum.done === sum.count && sum.count ? 'var(--green)' : 'var(--amber)', transition: 'width .2s' }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
              <span style={{ fontSize: 13, color: 'var(--text2)' }}>
                {tr('ประเมินแล้ว')} <b style={{ color: 'var(--text)' }}>{sum.done}/{sum.count}</b> {tr('ข้อ')} · {tr('รวม')} <b style={{ color: 'var(--text)' }}>{sum.total}/{sum.max}</b> · <b style={{ color: 'var(--text)' }}>{sum.percent.toFixed(2)}%</b>
                {sum.result && sum.done === sum.count && <> · <b style={{ color: sum.result === 'PASS' ? 'var(--green)' : 'var(--red)' }}>{tr(sum.result === 'PASS' ? 'ผ่าน' : 'ต้องปรับปรุง')}</b></>}
                <span style={{ color: 'var(--muted)' }}> ({tr('เกณฑ์')} {Number(passPct).toFixed(2)}%)</span>
                {lowItems.length > 0 && <span style={{ color: 'var(--amber)' }}> · Issue {lowItems.length} {tr('ข้อ')}</span>}
              </span>
              {blockers.length > 0 && (
                <span style={{ fontSize: 12, color: 'var(--red)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span>⚠ {blockers.join(' · ')}</span>
                  {nextTodo && (
                    <button type="button" className="pg-btn" style={{ padding: '2px 10px', fontSize: 12 }} onClick={() => jumpTo(nextTodo.act_checklist)}>
                      {tr('ไปข้อ')} {nextTodo.item_no} ↓
                    </button>
                  )}
                </span>
              )}
            </div>
            <span style={{ display: 'flex', gap: 8 }}>
              {onDelete && <DeleteButton onClick={onDelete} disabled={busy} title={tr('ลบใบตรวจ')} />}
              <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
              <BusyButton variant="primary" onClick={save} busy={busy} busyLabel={tr('กำลังบันทึก…')} disabled={blockers.length > 0}
                title={blockers.length ? blockers.join(' · ') : undefined}>{tr('บันทึกผลตรวจ')}</BusyButton>
            </span>
          </div>
        </div>
      </>}>
        <div ref={bodyRef} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{/* ลูกทุกตัว flexShrink 0 — กล่องหมวดห้ามถูกบีบ (ข้อซ้อนกัน) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 10 }}>
          <label><span style={lab}>{tr('ประเภทการตรวจ')}</span>
            <select style={inp} value={type} onChange={e => { setType(e.target.value); setAuditors(new Set()); syncTeam(e.target.value, area, at); }} disabled={!!edit || !!kind}>
              <option value="SELF">Self Audit</option><option value="COMMITTEE">Committee Audit</option>
            </select>
          </label>
          <label><span style={lab}>{tr('พื้นที่')}</span>
            <select style={inp} value={area} onChange={e => { setArea(e.target.value); if (type === 'SELF') setAuditors(new Set()); syncTeam(type, e.target.value, at); }} disabled={!!edit}>
              {ctx.areas.map(a => <option key={a.act_area} value={a.act_area}>{a.area_code} {a.act_area_name}</option>)}
            </select>
          </label>
          <label><span style={lab}>{tr('วันที่ตรวจ')}</span>
            <input style={inp} type="datetime-local" value={at} onChange={e => { setAt(e.target.value); syncTeam(type, area, e.target.value); }} />
          </label>
          {type === 'COMMITTEE' && (
            <label><span style={lab}>{tr('ทีมตรวจ')}</span>
              <select style={inp} value={team} onChange={e => { setTeam(e.target.value); setAuditors(new Set()); }}>
                {AUDIT_TEAMS.map(t => <option key={t} value={t}>{tr('ทีม')} {t}</option>)}
              </select>
            </label>
          )}
        </div>
        {area && (
          <div style={{ fontSize: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', flexShrink: 0, color: !checkWin || win.ok ? 'var(--text2)' : 'var(--red)' }}>
            <span><Icon glyph="📅" size="1em" /> {!checkWin ? tr('ใบเดิม — ไม่ได้เปลี่ยนวันที่ (ไม่ตรวจช่วงแผนซ้ำ)')
              : win.ok ? (type === 'COMMITTEE'
                ? `${tr('ตรงแผนรอบ')} ${win.plan?.round ?? '-'} · ${planRangeText(win.plan)} · ${tr('ทีม')} ${win.plan?.team || '-'}`
                : win.plan ? `${tr('ก่อนรอบ')} ${win.plan.round ?? ''} ${tr('เริ่ม')} ${planRangeText(win.plan).split('–')[0]} ✓` : tr('ไม่มีรอบตรวจถัดไปในแผน'))
              : `${tr(win.msg)} — ${tr('ช่วงตามแผน')}: ${win.ranges || tr('ไม่มี')}`}</span>
            {checkWin && !win.ok && canOverride && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, color: 'var(--amber)', cursor: 'pointer' }}>
                <input type="checkbox" checked={override} onChange={e => setOverride(e.target.checked)} /> {tr('บันทึกนอกช่วงแผน (ผู้ประสานงาน 5S)')}
              </label>
            )}
          </div>
        )}
        <div>
          <span style={lab}>{tr('ผู้ตรวจ')} <span style={{ color: 'var(--muted)' }}>· {tr('ผู้รับตรวจ')}: {owners.map(o => o.employee_name || o.employee_code).join(', ') || tr('ยังไม่มีเจ้าของพื้นที่ (ตั้งที่ Setting → ทีม)')}</span></span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {candidates.length ? candidates.map(c => {
              const on = auditors.has(c.code);
              return (
                <button key={c.code} type="button" onClick={() => toggle(c.code)}
                  style={{ padding: '4px 10px', borderRadius: 999, fontSize: 12, cursor: 'pointer', border: `1px solid ${on ? 'var(--green)' : 'var(--border2)'}`, background: on ? 'var(--green-dim)' : 'var(--card)', color: on ? 'var(--green)' : 'var(--text2)', fontWeight: on ? 700 : 400 }}>
                  {on ? '✓ ' : ''}{c.name || c.code} <span style={{ fontFamily: 'monospace', opacity: 0.7 }}>{c.code}</span>
                </button>
              );
            }) : <span style={{ fontSize: 12, color: 'var(--amber)' }}>{tr(type === 'COMMITTEE' ? 'ทีมนี้ยังไม่มีผู้ตรวจ (ตั้งที่ Setting → ทีม)' : 'พื้นที่นี้ยังไม่มีเจ้าของพื้นที่ (ตั้งที่ Setting → ทีม)')}</span>}
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
          {tr('เกณฑ์ให้คะแนน 1–5 ต่อข้อ · รวมทุกข้อคิดเป็น 100%')} · <span style={{ color: 'var(--amber)' }}>{tr('ข้อที่ได้ ≤ 3 ต้องแนบรูปปัญหา 16:9 และพิมพ์อธิบาย')}</span>
        </div>

        {pendRows.length > 0 && (
          <div style={{ border: '1px solid var(--amber)', borderRadius: 'var(--r-md)', padding: '8px 10px', background: 'var(--amber-dim)', display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
              {tr('Issue ค้างของพื้นที่นี้')} {pendRows.length} {tr('ข้อ')}{pendWait ? <> · <span style={{ color: 'var(--blue)' }}>{tr('รอผู้ตรวจยืนยัน')} {pendWait}</span></> : null}
            </span>
            {pendRows.map(r => (
              <div key={r.act_issue} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, flexWrap: 'wrap' }}>
                <StateChip st={issueState(r, today)} />
                <span style={{ fontFamily: 'monospace', color: 'var(--text2)' }}>{r.issue_no}</span>
                <span style={{ flex: 1, minWidth: 140, color: 'var(--text)' }}>{r.act02_checklist?.item_no} {r.act02_checklist?.act_checklist_name}</span>
                <button type="button" className="pg-btn" style={{ padding: '2px 10px', fontSize: 12 }} onClick={() => setPendOpen(r)}>
                  {tr(r.status === 'WAIT_VERIFY' && (rights.admin || rights.committee || rights.auditor) ? 'ตรวจยืนยัน' : 'เปิดดู')}
                </button>
              </div>
            ))}
          </div>
        )}
        {pend.key === pendKey && pend.err && <div style={{ fontSize: 12, color: 'var(--red)' }}>{tr('อ่าน Issue ค้างของพื้นที่ไม่ได้')}: {pend.err}</div>}

        {S_GROUPS.map((g, gi) => {
          const items = ctx.checklist.filter(i => i.s_group === g);
          if (!items.length) return null;
          const got = items.reduce((s, i) => s + (Number(scores[i.act_checklist]) || 0), 0);
          const max = items.reduce((s, i) => s + Number(i.score_max || 5), 0);
          return (
            <div key={g} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'hidden', flexShrink: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: 'var(--bg3)', fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                <span>{tr("ส")}{gi + 1} {tr(S_GROUP_LABEL[g])}</span><span style={{ color: 'var(--text2)' }}>{got}/{max}</span>
              </div>
              {items.map(i => {
                const low = isLow(scores[i.act_checklist]);
                const iss = issues[i.act_checklist] || {};
                const photo = photoOf(iss);
                const descOk = !!String(iss.description || '').trim();
                return (
                  <div key={i.act_checklist} data-item={i.act_checklist} style={{ borderTop: '1px solid var(--border)', scrollMarginTop: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px' }}>
                      <span style={{ width: 26, fontSize: 12, fontVariantNumeric: 'tabular-nums', color: scores[i.act_checklist] ? 'var(--muted)' : 'var(--amber)', fontWeight: scores[i.act_checklist] ? 400 : 700 }}
                        title={scores[i.act_checklist] ? undefined : tr('ยังไม่ได้ประเมิน')}>{i.item_no}</span>
                      <span style={{ flex: 1, fontSize: 13, color: 'var(--text)' }}>{i.act_checklist_name}</span>
                      <span style={{ display: 'flex', gap: 4 }}>
                        {Array.from({ length: Number(i.score_max || 5) }, (_, k) => k + 1).map(v => {
                          const on = Number(scores[i.act_checklist]) === v;
                          const tone = v <= ISSUE_MAX_SCORE ? 'red' : 'green';
                          return (
                            <button key={v} type="button" onClick={() => setScores(s => ({ ...s, [i.act_checklist]: v }))}
                              style={{ width: 30, height: 30, borderRadius: '50%', cursor: 'pointer', fontSize: 13, fontWeight: 700, border: `1px solid ${on ? `var(--${tone})` : 'var(--border2)'}`, background: on ? `var(--${tone}-dim)` : 'var(--card)', color: on ? `var(--${tone})` : 'var(--text2)' }}>{v}</button>
                          );
                        })}
                      </span>
                    </div>
                    {low && (
                      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap', padding: '4px 10px 10px 46px', background: 'var(--red-dim)' }}>
                        <div style={{ width: 192, flexShrink: 0 }}>
                          {photo ? (
                            <AttachImage url={photo} title={`${tr('รูปปัญหา')} · ${tr('ข้อ')} ${i.item_no}`} alt={tr('รูปปัญหา')}
                              maxHeight={108} imgStyle={{ width: 192, height: 108, objectFit: 'cover', borderRadius: 'var(--r-sm)' }} lazy={false} />
                          ) : (
                            <div style={{ width: 192, height: 108, border: '1px dashed var(--red)', borderRadius: 'var(--r-sm)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--red)', background: 'var(--card)' }}>
                              {tr('ยังไม่มีรูปปัญหา (16:9)')}
                            </div>
                          )}
                          <button type="button" className="pg-btn" style={{ marginTop: 6, width: '100%' }} onClick={() => choosePhoto(i.act_checklist)} disabled={busy}>
                            <Icon glyph="📷" size="1em" /> {tr(photo ? 'เปลี่ยนรูป' : 'แนบรูปปัญหา')}
                          </button>
                        </div>
                        <label style={{ flex: 1, minWidth: 200 }}>
                          <span style={{ ...lab, color: descOk ? 'var(--muted)' : 'var(--red)' }}>{tr('อธิบายปัญหา')} *</span>
                          <textarea rows={4} style={{ ...inp, resize: 'vertical', borderColor: descOk ? 'var(--border)' : 'var(--red)' }}
                            value={iss.description || ''} placeholder={tr('พบอะไร ตรงไหน ทำไมได้คะแนนนี้')}
                            onChange={e => patchIssue(i.act_checklist, { description: e.target.value })} />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
        {!ctx.checklist.length && <div style={{ fontSize: 13, color: 'var(--amber)' }}>{tr('ยังไม่มีหัวข้อตรวจของปีนี้ — เพิ่มที่ Setting → หัวข้อตรวจ')}</div>}

        <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={async (e) => {
            const p = e.target.files?.[0]; e.target.value = '';
            const f = await acceptImageFile(p);
            if (f && pickFor.current) setCropFor({ id: pickFor.current, file: f });
          }} />
        {pendOpen && (
          <IssueModal issue={pendOpen} rights={rights} auditNo={edit?.audit_no || null}
            areaName={(id) => { const a = ctx.areas.find(x => x.act_area === id); return a ? `${a.area_code} ${a.act_area_name}` : '-'; }}
            onClose={() => setPendOpen(null)} onDone={() => { setPendOpen(null); setPendTick(t => t + 1); }} />
        )}
        {cropFor && (
          <ImageCropModal file={cropFor.file} aspect={16 / 9} outputSize={1280} webp allowGif={false}
            title={tr('จัดรูปปัญหาให้อยู่ในกรอบ 16:9')} onCancel={() => setCropFor(null)} onConfirm={onCropped} />
        )}

        </div>

    </Modal>
  );
}
