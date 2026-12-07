/* 📦 LayoutTab ของหน้า /manpower-board (แยกจาก `src/pages/ManpowerBoard.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useMergeParams } from '../../utils/useTabParam';
import { useSearchParams } from 'react-router-dom';
import Segmented from '../../components/Segmented';
import { tr as trI18n } from '../../utils/i18n';
import { FactoryStaffView } from './FactoryStaffView';
import { LineLayoutView } from './LineLayoutView';

const LV_OPTS = [{ value: 'factory', label: 'ภาพรวมโรงงาน' }, { value: 'line', label: 'ผังรายไลน์' }];

export function LayoutTab(props) {
  const { tv } = props;
  const [params] = useSearchParams();
  const merge = useMergeParams();
  const lv = tv ? 'line' : (params.get('lv') || (params.get('lline') ? 'line' : 'factory'));
  const viewSwitch = tv ? null : <Segmented value={lv} options={LV_OPTS} label={trI18n('มุมมองผัง')} onChange={v => merge({ lv: v })} />;
  return lv === 'factory'
    ? <FactoryStaffView {...props} viewSwitch={viewSwitch} />
    : <LineLayoutView {...props} viewSwitch={viewSwitch} />;
}
