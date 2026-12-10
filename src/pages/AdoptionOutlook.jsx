import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import Page from '../components/Page';
import useTabParam from '../utils/useTabParam';
import useIsMobile from '../utils/useIsMobile';
import { tr } from '../utils/i18n';
import { loadAll } from './adoptionOutlook/data';
import { loadDeepDive } from './adoptionOutlook/deepDiveData';
import { Badge, cardSt } from './adoptionOutlook/shared';
import { DimensionTab } from './adoptionOutlook/DimensionTab';
import { DeepDiveTab } from './adoptionOutlook/DeepDiveTab';
import { LadderTab } from './adoptionOutlook/LadderTab';
import { DeptTab } from './adoptionOutlook/DeptTab';
import { RoiTab } from './adoptionOutlook/RoiTab';

/* ══ 🔮 ภาพเมื่อทุกแผนกใช้ครบ (Full-Adoption Outlook) · 2026-08-13 ═══════════════════════
   ทำอะไร: ตอบผู้บริหารว่า "ถ้าทุกแผนกใช้ระบบเต็มรูปแบบ จะได้อะไร" ด้วย 2 มุม
     1) ก่อน-หลัง รายแผนก — วัด "ความครบของข้อมูล" จากฐานจริง แล้วบอกว่าอะไรปลดล็อกเมื่อครบ
     2) เงินที่ประหยัดได้ (ROI) — แปลงเวลา/ของเสียที่ "วัดได้จริง" เป็นบาท

   ใครใช้: ผู้บริหาร/ผู้จัดการ (seed admin/manager) — เปิดในห้องประชุมแทนสไลด์

   กฎที่ยึด (ดู docs/ENGINEERING-PRINCIPLES.md):
   • **อ่านอย่างเดียว** ไม่เขียน DB · ทุก action = ลิงก์ไปหน้าที่ทำงานจริง
   • **ตัวเลขฝั่ง "วันนี้" มาจาก count จริงทั้งหมด ห้าม hardcode** — เปิดวันไหนก็ตรงวันนั้น
   • **แยก "ข้อเท็จจริง" ออกจาก "สมมติฐาน" ให้ขาด** — ป้ายเขียว "วัดจริง" vs ส้ม "สมมติฐาน"
     ฝั่ง "เมื่อใช้ครบ" จงใจเป็น *ความสามารถที่ปลดล็อก* ไม่ใช่ตัวเลขปั้น (ห้ามใส่เลขลอยๆ)
   • **ROI ไม่เดาแทนผู้ใช้** — rate บาท/ชม. ดึงจาก `cost_center_rates` ถ้ามี (ป้ายเขียว)
     ยังไม่มี = ให้กรอกสมมติฐานเอง + ชี้ไป /org-setup (ป้ายส้ม) · %ที่ลดได้ = ผู้ใช้ปรับเอง
   • **ห้ามเงียบ** — query ที่ error คืน null แล้วขึ้น "โหลดไม่ได้" ไม่ใช่โชว์ 0 (0 = คนละความหมาย)
   • **ไม่ scope ตาม section/line โดยตั้งใจ** — จอภาพรวมผู้บริหาร (precedent /factory-map,
     /group-overview) คุมด้วยสิทธิ์เข้าหน้าแทน

   ข้อจำกัดที่รู้ตัว: หน้านี้วัด "ความครบของข้อมูล" ไม่ได้วัด "คุณภาพของข้อมูล"
   (ลงครบแต่ลงมั่วก็ขึ้นเขียว) — การตรวจคุณภาพข้อมูลอยู่ที่หน้างานของแต่ละแผนก
   ═════════════════════════════════════════════════════════════════════════════════════════ */

export default function AdoptionOutlook() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  /* default = 'dim' — คำถามที่ผู้บริหารถามจริง ควรเป็นสิ่งแรกที่เห็น
     (ก่อน-หลัง/ROI เป็นรายละเอียดที่ค่อยกดเข้าไปดู) */
  const [tab, setTab] = useTabParam(['dim', 'deep', 'ladder', 'dept', 'roi'], 'dim');
  /* โหมดสาธิตอยู่ใน URL (?demo=on) เพื่อให้ refresh กลางที่ประชุมแล้วยังอยู่โหมดเดิม
     + ส่งลิงก์ให้คนอื่นเปิดดูโหมดเดียวกันได้ · ปิดเป็นค่าเริ่มต้นเสมอ (ของจริงต้องมาก่อน) */
  const [demoRaw, setDemoRaw] = useTabParam(['on', 'off'], 'off', 'demo');
  const demoOn = demoRaw === 'on';
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  /* แท็บเจาะปัญหาโหลดแยกตอนเปิดแท็บเท่านั้น — ไม่ถ่วงหน้าแรก และโหลดครั้งเดียวต่อการเปิดหน้า */
  const [dd, setDd] = useState(null);
  const [ddErr, setDdErr] = useState('');

  useEffect(() => {
    let alive = true;
    loadAll().then(r => { if (alive) setD(r); })
      .catch(e => { if (alive) setErr(e?.message || tr('โหลดข้อมูลไม่สำเร็จ')); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (tab !== 'deep' || dd || ddErr) return;
    let alive = true;
    loadDeepDive().then(r => { if (alive) setDd(r); })
      .catch(e => { if (alive) setDdErr(e?.message || tr('โหลดข้อมูลกะไม่สำเร็จ')); });
    return () => { alive = false; };
  }, [tab, dd, ddErr]);

  if (err) return (
    <Page>
      <PageHeader title={tr('ภาพเมื่อข้อมูลเชื่อมกันทั้งองค์กร')} icon="🔮" />
      <div style={{ ...cardSt, borderLeft: '4px solid var(--red)', fontSize: 13 }}>{tr('โหลดข้อมูลไม่สำเร็จ:')} {err}</div>
    </Page>
  );
  if (!d) return (
    <Page>
      <PageHeader title={tr('ภาพเมื่อข้อมูลเชื่อมกันทั้งองค์กร')} icon="🔮" />
      <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังนับข้อมูลจากฐานจริง…')}</div>
    </Page>
  );

  return (
    <Page>
      <PageHeader
        title={tr('ภาพเมื่อข้อมูลเชื่อมกันทั้งองค์กร')} icon="🔮"
        sub={`${tr("ข้อมูล ณ")} ${d.loss.to} · ${tr("ฝั่ง \"วันนี้\" นับสดจากฐานจริงทั้งหมด ไม่มีตัวเลขสมมติ")}`}
        tabs={[
          { key: 'dim', label: tr("มิติที่มองเห็นได้") },
          { key: 'deep', label: tr("เจาะ 1 กะจริง") },
          { key: 'ladder', label: tr("4 ระดับ (ถึง Prescriptive)") },
          { key: 'dept', label: tr("ก่อน-หลัง รายแผนก") },
          { key: 'roi', label: tr("เงินที่ประหยัดได้") },
        ]}
        tab={tab} onTab={setTab}
        actions={
          <button type="button" className="pg-btn" onClick={() => setDemoRaw(demoOn ? 'off' : 'on')} title={tr('เติมข้อมูลที่ยังไม่มีด้วยตัวเลขจำลอง เพื่อสาธิตให้เห็นหน้าตาคำตอบ')} style={{
            fontSize: 13, fontWeight: 700, padding: '7px 14px', borderRadius: 999, cursor: 'pointer',
            background: demoOn ? 'var(--blue)' : 'var(--bg3)', color: demoOn ? '#12081f' : 'var(--text)',
            border: `1px ${demoOn ? 'solid' : 'dashed'} ${demoOn ? 'var(--blue)' : 'var(--border2)'}`,
          }}>{tr('โหมดสาธิต')} {demoOn ? tr("เปิดอยู่") : tr("ปิด")}</button>
        }
      />

      {/* แถบอธิบายว่าอะไรจริง อะไรคาดการณ์ — ห้ามถอด (กันผู้บริหารเข้าใจผิดว่าตัวเลขอนาคตคือของจริง) */}
      <div style={{
        ...cardSt, borderLeft: '4px solid var(--accent2)', marginBottom: 12, fontSize: 12.5, lineHeight: 1.65,
      }}>
        <b>{tr('คำถามของหน้านี้:')}</b> {tr("เมื่อทุกแผนกใช้ระบบจริงและข้อมูลมองเห็นกันหมด — เราจะ")}<b>{tr('ตอบคำถามอะไรได้บ้างที่วันนี้ตอบไม่ได้')}</b> ({tr("สอบกลับ · คุมคุณภาพ · เห็นเครื่องเบี่ยงเบน · รู้ผลกระทบต่อการจัดส่ง · พยากรณ์ข้ามแผนก")} · prescriptive maintenance)
        <div style={{ marginTop: 6 }}>
          {tr("ป้าย")} <Badge tone="real">{tr('วัดจริง')}</Badge> = {tr("นับสดจากฐานข้อมูลตอนเปิดหน้า · ป้าย")} <Badge tone="guess">{tr('คาดการณ์')}</Badge> = {tr("สิ่งที่")}<b>{tr('ยังไม่เกิด')}</b> {tr("จะเป็นไปได้เมื่อข้อมูลครบ")}
        </div>
        <div style={{ marginTop: 6, color: 'var(--muted)' }}>
          {tr("หน้านี้อ่านอย่างเดียว ไม่แก้ไขข้อมูลใดๆ · ทุกปุ่มคือทางลัดไปหน้าที่ทำงานจริง")} ·
          <b> {tr('ทุกความสามารถในหน้านี้ใช้ข้อมูลที่ระบบเก็บอยู่แล้ว ไม่ต้องซื้อระบบเพิ่ม')}</b>
        </div>
      </div>

      {/* แถบเตือนโหมดสาธิต — ต้องเด่นและอยู่เหนือเนื้อหาเสมอ กันคนเปิดค้างแล้วเข้าใจว่าเป็นของจริง */}
      {demoOn && (
        <div style={{
          ...cardSt, borderLeft: '4px solid var(--blue)', background: 'var(--blue-dim)',
          marginBottom: 12, fontSize: 12.5, lineHeight: 1.6,
        }}>
          <b style={{ color: 'var(--blue)' }}>{tr('โหมดสาธิตเปิดอยู่')}</b> — {tr("ส่วนที่ข้อมูลจริงยังไม่มี ถูกเติมด้วย")}
          <b> {tr('ตัวเลขจำลอง')}</b> {tr("เพื่อให้เห็นว่า “หน้าตาคำตอบ” เป็นยังไงเมื่อทุกแผนกใช้ครบ")}
          <div style={{ marginTop: 5, color: 'var(--muted)' }}>
            {tr("ชื่อไลน์ · เครื่องจักร · สินค้า · ลูกค้า")} = <b>{tr('ของจริงจากฐานข้อมูล')}</b> ·
            {tr("ตัวเลขทั้งหมด")} = <b>{tr('สมมติ')}</b> ({tr("นิ่งไม่ดิ้นตอนรีเฟรช เพื่อให้สาธิตซ้ำได้เหมือนเดิม) · ชิปสีม่วง 🧪 = จุดข้อมูลที่ยังไม่มีจริง")} · <b>{tr('ปิดโหมดนี้เพื่อกลับไปดูสถานะจริง')}</b>
            <br />{tr('แท็บ')} <b>{tr('“ก่อน-หลัง รายแผนก”')}</b> {tr("แสดงสถานะจริงเสมอ ไม่ถูกจำลอง (เป็นตัววัดว่าต้องไปลงข้อมูลตรงไหน")})
          </div>
        </div>
      )}

      {tab === 'dim' && <DimensionTab c={d.c} ents={d.ents} demoOn={demoOn} day={d.loss.to} navigate={navigate} isMobile={isMobile} />}
      {tab === 'deep' && <DeepDiveTab dd={dd} err={ddErr} demoOn={demoOn} navigate={navigate} isMobile={isMobile} />}
      {tab === 'ladder' && <LadderTab c={d.c} navigate={navigate} isMobile={isMobile} />}
      {tab === 'dept' && <DeptTab c={d.c} navigate={navigate} isMobile={isMobile} />}
      {tab === 'roi' && <RoiTab c={d.c} loss={d.loss} rates={d.rates} demoOn={demoOn} day={d.loss.to} navigate={navigate} isMobile={isMobile} />}
    </Page>
  );
}
