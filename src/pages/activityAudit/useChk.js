/* ══ ✅ ตรวจประเมินกลาง — ตัวโหลด ══ อ่านไม่ได้ = คืน err ให้จอเขียนบอก (ห้ามขึ้นเป็น "ไม่มีข้อมูล") */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { fetchAllPages } from '../../utils/fetchByIds';
import { NO_RIGHTS } from './chk.js';

/** โหลดชุดคิวรี → { data, err } · `scope` เปลี่ยน = ล้างของเดิม · `tick` เปลี่ยน = โหลดใหม่โดยคงของเดิมไว้บนจอ (ตัวกรอง/แถวที่เลือกไม่หาย) */
export function useLoad(scope, tick, run) {
  const [got, setGot] = useState({ scope: null, data: null, err: '' });
  useEffect(() => {
    let alive = true;
    if (!scope) return undefined;
    run().then(data => { if (alive) setGot({ scope, data, err: '' }); }, e => { if (alive) setGot({ scope, data: null, err: e?.message || String(e) }); });
    return () => { alive = false; };
  }, [scope, tick]);   // eslint-disable-line react-hooks/exhaustive-deps
  return got.scope === scope ? got : { data: null, err: '' };
}
const ok = (r) => { if (r.error) throw new Error(r.error.message || String(r.error)); return r.rows || r.data; };
const all = async (run, orderBy) => ok(await fetchAllPages(run, { orderBy }));

/** แบบตรวจ + พื้นที่ + ทีม + สิทธิ์ ของกิจกรรม × ปี (ใช้ทุกแท็บ) */
export const loadBase = async (activity, year) => {
  const [cfg, topics, items, areas, team, rights, plan] = await Promise.all([
    supabase.from('chk_config').select('pass_percent, issue_score, due_days').eq('activity', activity).eq('year', year).maybeSingle(),
    supabase.from('chk_topic').select('chk_topic, topic_no, topic_name, is_open').eq('activity', activity).eq('year', year).order('topic_no'),
    fetchAllPages(() => supabase.from('chk_item').select('chk_item, chk_topic, item_no, item_name, score_max, is_open, chk_topic_row:chk_topic!inner(activity, year)').eq('chk_topic_row.activity', activity).eq('chk_topic_row.year', year), { orderBy: 'chk_item' }),
    supabase.from('act02_area').select('act_area, area_code, act_area_name, status').order('area_code'),
    supabase.from('act_team').select('employee_code, employee_name, role, unit, act_area').eq('activity', activity).eq('year', year).eq('status', 'Active').order('employee_code'),
    supabase.rpc('chk_rights', { p_activity: activity, p_year: year }),
    supabase.from('act_task').select('week_start, chk_topic').eq('activity', activity).eq('year', year).not('chk_topic', 'is', null),
  ]);
  return { cfg: cfg.error ? ok(cfg) : cfg.data, topics: ok(topics), items: ok(items), areas: ok(areas), team: ok(team), rights: { ...NO_RIGHTS, ...ok(rights) }, plan: ok(plan) };
};
export const loadAudits = (activity, year) => all(() => supabase.from('chk_audit')
  .select('chk_audit, audit_no, act_area, topics, audited_on, auditors, percent_score, pass_percent, result').eq('activity', activity).eq('year', year), 'chk_audit');
export const loadIssues = (activity, year) => all(() => supabase.from('chk_issue').select('*').eq('activity', activity).eq('year', year), 'chk_issue');
export const loadParts = (activity, year) => all(() => supabase.from('chk_audit_topic')
  .select('audited_on, act_area, chk_audit, chk_topic, topic_name, score, score_max').eq('activity', activity).eq('year', year), ['chk_audit', 'chk_topic']);
/** ของเดิมในใบ (แก้ไข) */
export const loadAuditDetail = async (id) => {
  const [s, i] = await Promise.all([
    supabase.from('chk_score').select('chk_item, item_no, item_name, score_max, score').eq('chk_audit', id),
    supabase.from('chk_issue').select('chk_item, description, photo_before, status').eq('chk_audit', id),
  ]);
  return { scores: ok(s), issues: ok(i) };
};
/** ทีมของทุกกิจกรรมในปี — 4 ตารางเดิม (5S · Smart Factory · CFO มีตารางของตัวเอง) */
export const loadPeople = async (year) => {
  const q = (t, cols) => all(() => supabase.from(t).select(cols).eq('year', year).eq('status', 'Active'), 'act_team');
  const base = 'employee_code, employee_name, role';
  const [acts, a, b, c, d] = await Promise.all([supabase.from('act_activity').select('code, name').order('sort_order'), q('act_team', `activity, unit, ${base}`), q('act02_team', `unit, ${base}`), q('act03_team', `unit, ${base}`), q('act08_team', base)]);
  const tag = (rows, activity) => rows.map(r => ({ ...r, activity }));
  return { acts: ok(acts), team: [...a, ...tag(b, 'act02'), ...tag(c, 'act03'), ...tag(d, 'act08')] };
};
