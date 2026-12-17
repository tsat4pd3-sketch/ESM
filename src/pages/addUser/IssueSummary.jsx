/* 🩺 แถบสรุปงานค้างของหน้า /add-user — ย้ายจาก AddUser.jsx (2026-12-10 · เรียกเป็นฟังก์ชันตรงตำแหน่งเดิม โครง React ไม่เปลี่ยน) */
import { tr } from '../../utils/i18n';
import { issueSummaryText, SEV_FIX } from '../../utils/userIssues';
import Icon from '../../components/Icon';

export function renderIssueSummary({ setTableIssue, tableIssue, setOnlyFixUsers, onlyFixUsers, setShowInfoIssues, showInfoIssues, openWl, setOpenWl, issueIdx }) {
        const { groups } = issueIdx;
        const row = (g) => (
          <div key={g.key} style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', fontSize: 12, padding: '3px 0' }}>
            <b style={{ minWidth: 84, color: g.sev === SEV_FIX ? 'var(--red)' : 'var(--text2)' }}><Icon glyph={g.icon} size="1em" /> {g.count} {tr('บัญชี')}</b>
            <span style={{ flex: '1 1 280px', minWidth: 0, color: 'var(--text2)' }}>
              {tr(g.what)} <span style={{ color: 'var(--muted)' }}>→ {tr(g.fix)}</span>
            </span>
            <button type="button" aria-pressed={tableIssue === g.key}
              onClick={() => {
                setTableIssue(t => (t === g.key ? null : g.key));
                setTimeout(() => document.getElementById('user-table-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
              }}
              title={tr('ให้ตารางรายชื่อด้านล่างโชว์เฉพาะบัญชีที่ค้างเรื่องนี้ (แก้แล้วจะหายจากตารางเอง)')}
              style={{ width: 'auto', fontSize: 11, padding: '2px 9px', cursor: 'pointer', borderRadius: 'var(--r-md)',
                border: `1px solid ${tableIssue === g.key ? 'var(--red)' : 'var(--border2)'}`,
                background: tableIssue === g.key ? 'var(--red-dim)' : 'var(--bg3)', color: 'var(--text2)' }}>
              {tableIssue === g.key ? tr("เลิกกรองตาราง") : tr("กรองตาราง")}
            </button>
            <button type="button" onClick={() => setOpenWl(o => (o === g.key ? null : g.key))} aria-expanded={openWl === g.key}
              style={{ width: 'auto', fontSize: 11, padding: '2px 9px', cursor: 'pointer', borderRadius: 'var(--r-md)',
                border: `1px solid ${openWl === g.key ? 'var(--accent)' : 'var(--border2)'}`,
                background: openWl === g.key ? 'var(--accent-dim)' : 'var(--bg3)', color: 'var(--text2)' }}>
              {openWl === g.key ? tr("ซ่อนรายชื่อ ▴") : tr("ดูรายชื่อ ▾")}
            </button>
          </div>
        );
        return (
          <div className="card" style={{ marginBottom: 12, padding: '9px 12px' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <b style={{ fontSize: 12.5, color: 'var(--text)' }}>{tr('งานค้างของทะเบียนบัญชี')}</b>
              <span style={{ fontSize: 12, color: issueIdx.fixUsers ? 'var(--red)' : 'var(--muted)', fontWeight: 700 }}>
                {issueSummaryText(issueIdx)}
              </span>
              <span style={{ flex: 1 }} />
              {issueIdx.fixUsers > 0 && (
                <button type="button" onClick={() => setOnlyFixUsers(v => !v)} aria-pressed={onlyFixUsers}
                  style={{ width: 'auto', fontSize: 11.5, padding: '3px 10px', cursor: 'pointer', borderRadius: 'var(--r-md)',
                    border: `1px solid ${onlyFixUsers ? 'var(--red)' : 'var(--border2)'}`,
                    background: onlyFixUsers ? 'var(--red-dim)' : 'var(--bg3)', color: 'var(--text2)' }}>
                  {onlyFixUsers ? tr("แสดงทุกบัญชี") : `${tr("ตารางเฉพาะ")} ${issueIdx.fixUsers} ${tr("บัญชีที่ต้องแก้")}`}
                </button>
              )}
            </div>
            {groups.fix.length > 0 && (
              <div style={{ marginTop: 6 }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--red)', marginBottom: 2 }}>
                  🔴 {tr("ต้องแก้ — ระบบให้เห็น/ตัดสินผิดอยู่ตอนนี้")}
                </div>
                {groups.fix.map(row)}
              </div>
            )}
            {groups.info.length > 0 && (
              <div style={{ marginTop: 6 }}>
                <button type="button" aria-expanded={showInfoIssues}
                  onClick={() => {
                    setShowInfoIssues(v => !v);
                    if (showInfoIssues && groups.info.some(g => g.key === openWl)) setOpenWl(null);
                  }}
                  style={{ width: 'auto', fontSize: 11.5, fontWeight: 700, padding: '2px 0', cursor: 'pointer',
                    background: 'none', border: 'none', color: 'var(--muted)' }}>
                  {<><Icon glyph="ℹ️" size="1em" /> {tr('ข้อมูลประกอบ — ไม่มีผลกับสิทธิ์ ไม่ต้องรีบแก้ (')}</>}{issueIdx.infoTotal} {tr('เรื่อง)')} {showInfoIssues ? tr("พับ") : tr("กาง")}
                </button>
                {showInfoIssues && groups.info.map(row)}
              </div>
            )}
          </div>
        );
      }
