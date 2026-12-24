/* 📋 ตาราง "รายการเครื่อง + สถานะ" ของหน้าบันทึกผลตรวจ PM / AM / งานช่าง AM (24/12 · UI §6.73) — จอกว้าง
   กด + ท้ายแถว = popup ใบตรวจ (ตรวจ/แก้ไข/ประวัติ) · จอแคบยังเป็นการ์ดเดิมใน PMCheckData
   groups: [{ key, label, sub?, rows: [{ key, jig, info?, status: { tone, text }, done? }] }] · select (งานช่าง) = ติ๊กหลายเครื่อง */
import { Fragment } from 'react';
import { RegTable, regTd, regTh } from '../../components/RegistryTable';
import { CheckPlus, CheckState } from '../../components/StdCheck';
import useLang from '../../utils/useLang';

export function CheckListTable({ groups, infoHead, onOpen, select = null }) {
  const { tr } = useLang();
  const cols = select ? 6 : 5;
  return (
    <RegTable minWidth={760}>
      <thead><tr>
        {select && <th style={{ ...regTh, width: 36 }} />}
        <th style={regTh}>{tr('อุปกรณ์')}</th><th style={regTh}>{tr('เลขเครื่อง')}</th>
        <th style={regTh}>{infoHead}</th><th style={regTh}>{tr('สถานะ')}</th><th style={{ ...regTh, width: 48 }} />
      </tr></thead>
      <tbody>
        {groups.map(g => (
          <Fragment key={g.key}>
            <tr><td colSpan={cols} style={{ ...regTd, fontWeight: 800, background: 'var(--bg2-surf)' }}>
              {g.label}{g.sub && <span style={{ fontWeight: 600, color: 'var(--muted)' }}> {g.sub}</span>}
            </td></tr>
            {g.rows.map(r => (
              <tr key={r.key}>
                {select && <td className="tbl-free" style={regTd}><input type="checkbox" checked={select.has(r.jig.id)} onChange={() => select.toggle(r.jig.id)} aria-label={r.jig.name} /></td>}
                <td className="tbl-grow" style={{ ...regTd, width: '34%', fontWeight: 700 }}>{r.jig.name}</td>
                <td style={{ ...regTd, fontFamily: 'monospace' }}>{[r.jig.machine_no, r.jig.jig_no].filter(Boolean).join(' · ') || '—'}</td>
                <td className="tbl-grow" style={{ ...regTd, color: 'var(--text2)' }}>{r.info || '—'}</td>
                <td style={regTd}><CheckState tone={r.status.tone}>{r.status.text}</CheckState></td>
                <td className="tbl-free" style={{ ...regTd, textAlign: 'right' }}><CheckPlus done={!!r.done} name={r.jig.name} onClick={() => onOpen(r.jig)} /></td>
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </RegTable>
  );
}
