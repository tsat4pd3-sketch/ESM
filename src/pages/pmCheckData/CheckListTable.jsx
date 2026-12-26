/* 📋 ตาราง "รายการเครื่อง + สถานะ" ของหน้าบันทึกผลตรวจ PM / AM / งานช่าง AM (24/12 · UI §6.73) — จอกว้าง
   เลือกแถว แล้วกดเพิ่ม (ลงผล) / แก้ไข (ประวัติ) บน Tool Bar = popup ใบตรวจ (25/12 · UI §6.74) · จอแคบยังเป็นการ์ดเดิมใน PMCheckData
   groups: [{ key, label, sub?, rows: [{ key, jig, info?, status: { tone, text }, done? }] }] · select (งานช่าง) = ติ๊กหลายเครื่อง */
import { Fragment } from 'react';
import { RegTable, regTd, regTh } from '../../components/RegistryTable';
import { CheckPlus, CheckState } from '../../components/StdCheck';
import useLang from '../../utils/useLang';
import useRowPick from '../../components/RowPick';
import { usePageTools } from '../../components/Page';

export function CheckListTable({ groups, infoHead, onOpen, onEdit, onGoSelected, select = null }) {
  const { tr } = useLang();
  const rows = groups.flatMap(g => g.rows);
  const pick = useRowPick(rows, r => r.key);
  const anySel = !!select && rows.some(r => select.has(r.jig.id));
  usePageTools(!pick.on ? null : (select ? [
    { key: 'add', disabled: !anySel, why: 'เลือกแถวในตารางก่อน', onClick: () => onGoSelected?.() },
  ] : [
    pick.tool('add', r => onOpen(r.jig), { label: tr('บันทึกผลตรวจ') }),
    onEdit && pick.tool('edit', r => onEdit(r.jig), { label: tr('ประวัติและแก้ไขใบตรวจ') }),
  ]).filter(Boolean));
  const rowProps = r => (!pick.on ? null : select
    ? { className: `row-pick${select.has(r.jig.id) ? ' picked' : ''}`, 'aria-selected': select.has(r.jig.id), onClick: e => { if (!e.target.closest('input')) select.toggle(r.jig.id); } }
    : pick.row(r, x => onOpen(x.jig)));
  const pickOn = pick.on;   // จอคอม: เลือกแถวแล้วกดปุ่มบน Tool Bar (UI §6.74) — ไม่มี + ท้ายแถว
  const cols = (select ? 6 : 5) - (pickOn ? 1 : 0);
  return (
    <RegTable sortable minWidth={760}>
      <thead><tr>
        {select && <th style={{ ...regTh, width: 36 }} />}
        <th style={regTh}>{tr('อุปกรณ์')}</th><th style={regTh}>{tr('เลขเครื่อง')}</th>
        <th style={regTh}>{infoHead}</th><th style={regTh}>{tr('สถานะ')}</th>{!pickOn && <th style={{ ...regTh, width: 48 }} />}
      </tr></thead>
      <tbody>
        {groups.map(g => (
          <Fragment key={g.key}>
            <tr data-group=""><td colSpan={cols} style={{ ...regTd, fontWeight: 800, background: 'var(--bg2-surf)' }}>
              {g.label}{g.sub && <span style={{ fontWeight: 600, color: 'var(--muted)' }}> {g.sub}</span>}
            </td></tr>
            {g.rows.map(r => (
              <tr key={r.key} {...rowProps(r)}>
                {select && <td className="tbl-free" style={regTd}><input type="checkbox" checked={select.has(r.jig.id)} onChange={() => select.toggle(r.jig.id)} aria-label={r.jig.name} /></td>}
                <td className="tbl-grow" style={{ ...regTd, width: '34%', fontWeight: 700 }}>{r.jig.name}</td>
                <td style={{ ...regTd, fontFamily: 'monospace' }}>{[r.jig.machine_no, r.jig.jig_no].filter(Boolean).join(' · ') || '—'}</td>
                <td className="tbl-grow" style={{ ...regTd, color: 'var(--text2)' }}>{r.info || '—'}</td>
                <td style={regTd}><CheckState tone={r.status.tone}>{r.status.text}</CheckState></td>
                {!pickOn && <td className="tbl-free" style={{ ...regTd, textAlign: 'right' }}><CheckPlus done={!!r.done} name={r.jig.name} onClick={() => onOpen(r.jig)} /></td>}
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </RegTable>
  );
}
