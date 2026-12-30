import { tr } from '../utils/i18n';

/** ขั้นตอนของใบในป๊อปอัป — ทำแล้ว / ทำอยู่ / ยังไม่ถึง */
export default function SlipSteps({ steps, at }) {
  return (
    <ol style={{ display: 'flex', gap: 8, listStyle: 'none', margin: '0 0 14px', padding: 0 }}>
      {steps.map((label, i) => {
        const done = i < at, now = i === at;
        const c = done ? 'var(--green)' : now ? 'var(--accent)' : 'var(--border2)';
        return (
          <li key={label} aria-current={now ? 'step' : undefined} style={{ flex: 1, minWidth: 0, borderTop: `3px solid ${c}`, paddingTop: 6, fontSize: 12.5, fontWeight: now ? 800 : 600, color: done || now ? 'var(--text)' : 'var(--muted)' }}>
            {i + 1}. {tr(label)}{done ? ' ✓' : ''}
          </li>
        );
      })}
    </ol>
  );
}
