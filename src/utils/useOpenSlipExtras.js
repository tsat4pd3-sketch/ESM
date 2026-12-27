import { useCallback, useState } from 'react';
import { supabaseDR } from '../supabaseClient';
import { fetchAllPages } from './fetchByIds';
import { useLiveBoard } from './useLiveBoard';
import { DEFAULT_STALE_MIN } from './stockReceipts';

/* 📋 คิวที่บอร์ดสโตร์ไม่ได้โหลดเอง (ใบรอรับเข้า · ใบส่งชุบที่ยังเปิด) — ให้ตาราง "ทุกใบ" ครบทุกชนิด (27/12)
   `direction` = 'in' | 'out' | 'both' · null = ไม่โหลด · อ่านไม่ได้ = `error` (จอต้องเขียน ห้ามกลายเป็น "ไม่มีใบ") */
const RECEIPT_COLS = 'id, mat_no, part_name, source_line, dest_line_name, qty_expected, status, created_at';
const PLATING_COLS = 'id, vendor, before_mat, after_mat, part_name, qty_sent, qty_received, qty_written_off, status, sent_at';

export default function useOpenSlipExtras(direction) {
  const [state, setState] = useState({ receipts: [], plating: [], stale: {}, error: '', loaded: false });
  const wantReceipts = direction === 'in' || direction === 'both';
  const load = useCallback(async () => {
    const [rc, pl, rules] = await Promise.all([
      wantReceipts ? fetchAllPages(() => supabaseDR.from('stock_receipts').select(RECEIPT_COLS).eq('status', 'pending'), { orderBy: 'id' }) : { rows: [] },
      fetchAllPages(() => supabaseDR.from('plating_orders').select(PLATING_COLS).eq('status', 'open'), { orderBy: 'id' }),
      wantReceipts ? supabaseDR.from('stock_inflow_rules').select('dest_line_name, stale_after_min') : { data: [] },
    ]);
    const stale = {};
    (rules.data || []).forEach(r => { stale[r.dest_line_name] = Math.min(stale[r.dest_line_name] ?? Infinity, r.stale_after_min || DEFAULT_STALE_MIN); });
    const error = [rc, pl].map(x => x.error?.message || x.error || (x.truncated ? 'ข้อมูลเกินเพดานที่โหลดได้' : '')).filter(Boolean).join(' · ');
    /* คิวที่ล้ม = คงของรอบก่อน */
    setState(p => ({ receipts: rc.error ? p.receipts : rc.rows, plating: pl.error ? p.plating : pl.rows, stale, error, loaded: true }));
  }, [wantReceipts]);
  useLiveBoard(load, { tables: ['stock_receipts', 'plating_orders'], topic: `store-slip-extras-${direction}`, enabled: !!direction });
  return { ...state, staleOf: (dest) => state.stale[dest] || DEFAULT_STALE_MIN };
}
