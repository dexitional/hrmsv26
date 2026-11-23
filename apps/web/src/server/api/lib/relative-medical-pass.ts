import { relativeAliveStatus } from '#/lib/relative-medical-pass'
import { properName } from '#/lib/text-case'
import { one } from './db'
import { AppError, notFound } from './errors'

type Relative = {
  id: number; staffNo: number; fname: string | null; mname: string | null; lname: string | null;
  code: string | null; relation: string | null; dob: string | null; gender: string | null; alive: unknown; active: unknown;
}
const findRelative = (staffNo: number, id: number) => one<Relative>(
  `SELECT id,staff_no,fname,mname,lname,code,relation,NULLIF(dob,'0000-00-00') AS dob,gender,alive,active
   FROM staff_rel WHERE staff_no=? AND id=?`, [staffNo, id],
)

export async function loadRelativeMedicalPass(staffNo: number, id: number, find = findRelative) {
  if (!Number.isSafeInteger(id) || id <= 0) throw notFound('Relative')
  const relative = await find(staffNo, id)
  if (!relative || Number(relative.staffNo) !== staffNo || relativeAliveStatus(relative.active) !== 'Alive') throw notFound('Relative')
  if (relativeAliveStatus(relative.alive) !== 'Alive')
    throw new AppError('A medical pass is available only for relatives recorded as alive. Contact HR if this record needs correcting.', 422)
  const code = relative.code?.trim()
  if (!code) throw new AppError('This relative has no code yet. Please contact HR before printing a medical pass.', 422)
  return {
    id: relative.id, name: properName([relative.fname, relative.mname, relative.lname].filter(Boolean).join(' ')) ?? '',
    code, relation: relative.relation, dob: relative.dob, gender: relative.gender,
  }
}
