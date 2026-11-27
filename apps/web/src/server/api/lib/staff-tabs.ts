import { ACTIVE_IN } from './hr'

// A later exit supersedes an old post-retirement contract. A contract starting
// after retirement still belongs in Contract, without changing its history.
const CONTRACT_SQL = `(COALESCE(s.staff_status = 'CONTRACT', 0) OR (
  COALESCE(s.staff_status IN ${ACTIVE_IN} OR s.staff_status = 'RETIRED', 0) AND EXISTS (
    SELECT 1 FROM postretire pr WHERE pr.staff_no = s.staff_no AND pr.active = '1'
      AND pr.end_post >= CURDATE()
      AND (s.exit_date IS NULL OR s.exit_date < pr.start_post))))`

export const STAFF_TAB_SQL: Record<string, string> = {
  active: `s.staff_status IN ${ACTIVE_IN} AND NOT ${CONTRACT_SQL}`,
  contract: CONTRACT_SQL,
  inactive: `(s.staff_status IS NULL OR s.staff_status NOT IN ${ACTIVE_IN}) AND NOT ${CONTRACT_SQL}`,
}
