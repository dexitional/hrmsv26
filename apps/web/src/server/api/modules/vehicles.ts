// Staff vehicles & maintenance (0048).
//   GET  /api/vehicles?q=&type=&status=&page=        registered vehicles      POST /   PUT /:id   DELETE /:id
//   GET  /api/vehicles/summary                         counts for the page
//   POST /api/vehicles/:id/inspection                  schedule one inspection  { scheduledDate, docsDue }
//   GET  /api/vehicles/inspections?status=&exercise=&q=&page=   GET /api/vehicles/inspections/:id
//   POST /api/vehicles/inspections/:id/result          the inspector's record (date set on save)
//   POST /api/vehicles/inspections/:id/cancel
//   GET  /api/vehicles/exercises   POST /api/vehicles/exercises   mass inspection: stage every active vehicle
//   GET  /api/vehicles/passes?q=&category=&status=&page=   POST /api/vehicles/passes   POST /api/vehicles/passes/:id/revoke
//
// Owners are told in their portal inbox (category VEHICLE) when an inspection
// is staged, documents are rejected, the verdict is given and a pass issued.
import { Hono } from 'hono'
import { inspectionExerciseSchema, inspectionResultSchema, inspectionScheduleSchema, vehiclePassSchema, vehicleSchema } from '#/lib/schemas'
import { requirePermission } from '../lib/auth'
import { audit } from '../lib/audit'
import { exec, insert, like, one, paging, parseId, rows, scalar, withTransaction } from '../lib/db'
import { AppError, notFound } from '../lib/errors'
import { nameSql, requireStaff } from '../lib/hr'
import { inbox } from '../lib/inbox'
import { validate } from '../lib/validate'

const view = requirePermission('vehicles', 'view')
const edit = requirePermission('vehicles', 'edit')
const manage = requirePermission('vehicles', 'manage')

const OPEN = "('STAGED', 'DOCS_SUBMITTED')"

export const VEHICLE_COLUMNS = `v.id, v.vehicle_type, v.make, v.model, v.plate_no, v.engine_capacity, v.chassis_no, v.color,
  NULLIF(v.registration_date, '0000-00-00') AS registration_date, v.description, v.status, v.owner_name, v.owner_staff_no,
  NULLIF(v.application_date, '0000-00-00') AS application_date, v.source, v.created_at`

/** The latest inspection and active pass of each vehicle. */
export const VEHICLE_EXTRAS = `
  (SELECT i.status FROM hrms_vehicle_inspections i WHERE i.vehicle_id = v.id ORDER BY i.id DESC LIMIT 1) AS inspection_status,
  (SELECT i.verdict FROM hrms_vehicle_inspections i WHERE i.vehicle_id = v.id ORDER BY i.id DESC LIMIT 1) AS inspection_verdict,
  (SELECT i.inspected_at FROM hrms_vehicle_inspections i WHERE i.vehicle_id = v.id AND i.status = 'INSPECTED' ORDER BY i.id DESC LIMIT 1) AS last_inspected,
  (SELECT p.pass_no FROM hrms_vehicle_passes p WHERE p.vehicle_id = v.id AND p.status = 'ACTIVE' ORDER BY p.id DESC LIMIT 1) AS pass_no`

const INSPECTION_COLUMNS = `i.id, i.vehicle_id, i.exercise_id, x.title AS exercise_title, NULLIF(i.scheduled_date, '0000-00-00') AS scheduled_date,
  NULLIF(i.docs_due, '0000-00-00') AS docs_due, i.roadworthy_doc, i.insurance_doc, i.docs_submitted_at, i.docs_status, i.pass_no,
  i.inspected_at, i.inspected_by, i.remarks, i.verdict, i.status, i.created_at,
  v.plate_no, v.make, v.model, v.vehicle_type, v.color, v.owner_name, v.owner_staff_no, ${nameSql()} AS owner_full_name`
const INSPECTION_FROM = `FROM hrms_vehicle_inspections i JOIN hrms_vehicles v ON v.id = i.vehicle_id
  LEFT JOIN hrms_inspection_exercises x ON x.id = i.exercise_id LEFT JOIN staff s ON s.staff_no = v.owner_staff_no`

const describe = (v: { plateNo: string; make?: string | null; model?: string | null }) => [v.make, v.model].filter(Boolean).join(' ') + ` (${v.plateNo})`

/** Tells the owner (if a member of staff) that an inspection was staged. */
function tellStaged(v: { ownerStaffNo: number | null; plateNo: string; make: string | null; model: string | null }, docsDue: string | null, date: string | null) {
  if (!v.ownerStaffNo) return
  inbox({
    staffNo: Number(v.ownerStaffNo),
    category: 'VEHICLE',
    priority: 'URGENT',
    title: `Vehicle inspection: upload your documents for ${v.plateNo}`,
    message: `An inspection of your vehicle ${describe(v)} has been scheduled${date ? ` for ${date}` : ''}. Upload your road-worthiness certificate and insurance certificate (PDF) in the staff portal${docsDue ? ` by ${docsDue}` : ''}, so the inspector can verify them before the physical inspection.`,
    link: '/portal/vehicles',
    linkLabel: 'Upload documents',
  })
}

/** A new pass number: UCC-P-2026-00012 (personal) or UCC-C-2026-00003 (commercial). */
async function nextPassNo(category: string, conn?: Parameters<typeof scalar>[2]) {
  const year = new Date().getFullYear()
  const prefix = `UCC-${category === 'COMMERCIAL' ? 'C' : 'P'}-${year}-`
  const last = await scalar<string>('SELECT MAX(pass_no) FROM hrms_vehicle_passes WHERE pass_no LIKE ?', [`${prefix}%`], conn)
  const n = last ? Number(String(last).slice(prefix.length)) + 1 : 1
  return `${prefix}${String(n).padStart(5, '0')}`
}

export const vehiclesRoute = new Hono()
  .get('/summary', view, async (c) => {
    const r = await one<Record<string, number>>(
      `SELECT (SELECT COUNT(*) FROM hrms_vehicles) AS vehicles, (SELECT COUNT(*) FROM hrms_vehicles WHERE status = 'ACTIVE') AS active,
              (SELECT COUNT(*) FROM hrms_vehicles WHERE status = 'INACTIVE') AS pending,
              (SELECT COUNT(*) FROM hrms_vehicle_inspections WHERE status = 'STAGED') AS awaiting_docs,
              (SELECT COUNT(*) FROM hrms_vehicle_inspections WHERE status = 'DOCS_SUBMITTED') AS to_inspect,
              (SELECT COUNT(*) FROM hrms_vehicle_passes WHERE status = 'ACTIVE' AND (valid_until IS NULL OR valid_until >= CURDATE())) AS passes`,
    )
    return c.json(Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [k, Number(v)])))
  })

  // ------------------------------------------------------------ Inspections
  .get('/inspections', view, async (c) => {
    const q = c.req.query()
    const { page, pageSize, limit, offset } = paging(q, 25)
    const where = ['1 = 1']
    const params: Array<unknown> = []
    if (q.status === 'PASSED' || q.status === 'FAILED') (where.push("i.status = 'INSPECTED' AND i.verdict = ?"), params.push(q.status))
    else if (q.status) (where.push('i.status = ?'), params.push(q.status))
    if (q.exercise) (where.push('i.exercise_id = ?'), params.push(Number(q.exercise)))
    if (q.q) (where.push(`(v.plate_no LIKE ? OR v.owner_name LIKE ? OR ${nameSql()} LIKE ? OR v.owner_staff_no LIKE ? OR i.pass_no LIKE ?)`), params.push(like(q.q), like(q.q), like(q.q), like(q.q), like(q.q)))
    const w = where.join(' AND ')
    const [data, total, counts] = await Promise.all([
      rows(`SELECT ${INSPECTION_COLUMNS} ${INSPECTION_FROM} WHERE ${w} ORDER BY FIELD(i.status, 'DOCS_SUBMITTED', 'STAGED', 'INSPECTED', 'CANCELLED'), i.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]),
      scalar(`SELECT COUNT(*) ${INSPECTION_FROM} WHERE ${w}`, params),
      rows<{ status: string; n: number }>(
        `SELECT IF(i.status = 'INSPECTED', i.verdict, i.status) AS status, COUNT(*) AS n ${INSPECTION_FROM} ${q.exercise ? 'WHERE i.exercise_id = ?' : ''} GROUP BY 1`,
        q.exercise ? [Number(q.exercise)] : [],
      ),
    ])
    return c.json({ data, total, page, pageSize, counts: counts.map((x) => ({ status: x.status, count: Number(x.n) })) })
  })
  .get('/inspections/:id', view, async (c) => {
    const r = await one(`SELECT ${INSPECTION_COLUMNS} ${INSPECTION_FROM} WHERE i.id = ?`, [parseId(c.req.param('id'))])
    if (!r) throw notFound('Inspection')
    return c.json(r)
  })
  .post('/inspections/:id/result', edit, validate('json', inspectionResultSchema), async (c) => {
    const id = parseId(c.req.param('id'))
    const d = c.req.valid('json')
    const i = await one<{ status: string; vehicleId: number; plateNo: string; make: string; model: string | null; ownerStaffNo: number | null; roadworthyDoc: string | null }>(
      `SELECT i.status, i.vehicle_id, v.plate_no, v.make, v.model, v.owner_staff_no, i.roadworthy_doc ${INSPECTION_FROM} WHERE i.id = ?`,
      [id],
    )
    if (!i) throw notFound('Inspection')
    if (i.status === 'CANCELLED') throw new AppError('This inspection was cancelled.', 409)
    if (d.passNo && (await one("SELECT id FROM hrms_vehicle_inspections WHERE pass_no = ? AND id <> ? AND vehicle_id <> ?", [d.passNo, id, i.vehicleId])))
      throw new AppError(`Pass ${d.passNo} is already recorded on another vehicle.`, 409)
    // Rejected documents send it back to the owner; a verdict closes it.
    const status = d.verdict !== 'PENDING' ? 'INSPECTED' : d.docsStatus === 'REJECTED' ? 'STAGED' : i.roadworthyDoc ? 'DOCS_SUBMITTED' : 'STAGED'
    await exec(
      `UPDATE hrms_vehicle_inspections SET docs_status = ?, verdict = ?, pass_no = ?, inspected_by = ?, remarks = ?, status = ?, inspector_user_id = ?,
              inspected_at = ${d.verdict !== 'PENDING' ? 'NOW()' : 'inspected_at'} WHERE id = ?`,
      [d.docsStatus, d.verdict, d.passNo, d.inspectedBy, d.remarks, status, c.get('user').id, id],
    )
    // A vehicle that passes inspection is active; one that fails is not.
    if (d.verdict === 'PASSED') await exec("UPDATE hrms_vehicles SET status = 'ACTIVE' WHERE id = ?", [i.vehicleId])
    if (i.ownerStaffNo) {
      const v = describe(i)
      if (d.verdict === 'PASSED' || d.verdict === 'FAILED')
        inbox({
          staffNo: Number(i.ownerStaffNo),
          category: 'VEHICLE',
          priority: d.verdict === 'FAILED' ? 'URGENT' : 'IMPORTANT',
          title: `Your vehicle ${i.plateNo} ${d.verdict === 'PASSED' ? 'passed' : 'did not pass'} inspection`,
          message: `The inspection of ${v} has been completed by ${d.inspectedBy}. Verdict: ${d.verdict === 'PASSED' ? 'passed' : 'failed'}.${d.passNo ? ` UCC vehicle pass: ${d.passNo}.` : ''}${d.remarks ? ` Inspector's remarks: ${d.remarks}` : ''}`,
          link: '/portal/vehicles',
          linkLabel: 'See my vehicles',
        })
      else if (d.docsStatus === 'REJECTED')
        inbox({
          staffNo: Number(i.ownerStaffNo),
          category: 'VEHICLE',
          priority: 'URGENT',
          title: `Upload your vehicle documents again (${i.plateNo})`,
          message: `The documents you uploaded for ${v} could not be verified.${d.remarks ? ` ${d.remarks}` : ''} Please upload a clear road-worthiness certificate and insurance certificate again.`,
          link: '/portal/vehicles',
          linkLabel: 'Upload documents',
        })
    }
    audit(c.get('user'), 'update', 'vehicle', i.vehicleId, `Inspection #${id} of ${i.plateNo}: documents ${d.docsStatus.toLowerCase()}, verdict ${d.verdict.toLowerCase()}`)
    return c.json({ ok: true, status })
  })
  .post('/inspections/:id/cancel', edit, async (c) => {
    const id = parseId(c.req.param('id'))
    const r = await exec(`UPDATE hrms_vehicle_inspections SET status = 'CANCELLED' WHERE id = ? AND status IN ${OPEN}`, [id])
    if (!r.affectedRows) throw new AppError('Only an inspection still in progress can be cancelled.', 409)
    audit(c.get('user'), 'update', 'vehicle', 0, `Cancelled vehicle inspection #${id}`)
    return c.json({ ok: true })
  })

  // ------------------------------------------------------------ Mass inspection exercises
  .get('/exercises', view, async (c) =>
    c.json(
      await rows(
        `SELECT x.id, x.title, x.docs_due, x.inspection_date, x.notes, x.staged, x.created_at,
                SUM(i.status = 'STAGED') AS awaiting_docs, SUM(i.status = 'DOCS_SUBMITTED') AS to_inspect,
                SUM(i.status = 'INSPECTED' AND i.verdict = 'PASSED') AS passed, SUM(i.status = 'INSPECTED' AND i.verdict = 'FAILED') AS failed
           FROM hrms_inspection_exercises x LEFT JOIN hrms_vehicle_inspections i ON i.exercise_id = x.id
          GROUP BY x.id ORDER BY x.id DESC`,
      ),
    ),
  )
  .post('/exercises', manage, validate('json', inspectionExerciseSchema), async (c) => {
    const d = c.req.valid('json')
    const vehicles = await rows<{ id: number; ownerStaffNo: number | null; plateNo: string; make: string | null; model: string | null }>(
      `SELECT v.id, v.owner_staff_no, v.plate_no, v.make, v.model FROM hrms_vehicles v
        WHERE v.status = 'ACTIVE' AND NOT EXISTS (SELECT 1 FROM hrms_vehicle_inspections i WHERE i.vehicle_id = v.id AND i.status IN ${OPEN})`,
    )
    if (!vehicles.length) throw new AppError('There are no active vehicles without an inspection in progress.', 422)
    const id = await withTransaction(async (conn) => {
      const xid = await insert('hrms_inspection_exercises', { title: d.title, docsDue: d.docsDue, inspectionDate: d.inspectionDate, notes: d.notes, staged: vehicles.length, createdBy: c.get('user').id }, conn)
      for (const v of vehicles)
        await exec('INSERT INTO hrms_vehicle_inspections (vehicle_id, exercise_id, scheduled_date, docs_due, created_by) VALUES (?, ?, ?, ?, ?)', [v.id, xid, d.inspectionDate, d.docsDue, c.get('user').id], conn)
      return xid
    })
    for (const v of vehicles) tellStaged(v, d.docsDue, d.inspectionDate)
    audit(c.get('user'), 'create', 'vehicle', 0, `Mass inspection "${d.title}": ${vehicles.length} vehicles staged`)
    return c.json({ id, staged: vehicles.length }, 201)
  })

  // ------------------------------------------------------------ Passes
  .get('/passes', view, async (c) => {
    const q = c.req.query()
    const { page, pageSize, limit, offset } = paging(q, 25)
    const where = ['1 = 1']
    const params: Array<unknown> = []
    if (q.category) (where.push('p.category = ?'), params.push(q.category))
    if (q.status === 'EXPIRED') where.push("p.status = 'ACTIVE' AND p.valid_until < CURDATE()")
    else if (q.status === 'ACTIVE') where.push("p.status = 'ACTIVE' AND (p.valid_until IS NULL OR p.valid_until >= CURDATE())")
    else if (q.status) (where.push('p.status = ?'), params.push(q.status))
    if (q.q) (where.push(`(p.pass_no LIKE ? OR p.plate_no LIKE ? OR v.plate_no LIKE ? OR p.buyer_name LIKE ? OR ${nameSql()} LIKE ? OR p.staff_no LIKE ?)`), params.push(...Array(6).fill(like(q.q))))
    const from = `FROM hrms_vehicle_passes p LEFT JOIN hrms_vehicles v ON v.id = p.vehicle_id LEFT JOIN staff s ON s.staff_no = p.staff_no WHERE ${where.join(' AND ')}`
    const [data, total] = await Promise.all([
      rows(
        `SELECT p.id, p.pass_no, p.category, p.vehicle_id, p.staff_no, ${nameSql()} AS staff_name, p.buyer_name, p.buyer_phone, p.buyer_org,
                COALESCE(v.plate_no, p.plate_no) AS plate_no, v.make, v.model, p.amount, p.issued_at, p.valid_until, p.remarks,
                IF(p.status = 'ACTIVE' AND p.valid_until < CURDATE(), 'EXPIRED', p.status) AS status
           ${from} ORDER BY p.id DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      ),
      scalar(`SELECT COUNT(*) ${from}`, params),
    ])
    return c.json({ data, total, page, pageSize })
  })
  .post('/passes', edit, validate('json', vehiclePassSchema), async (c) => {
    const d = c.req.valid('json')
    let plate = d.plateNo
    if (d.vehicleId) {
      const v = await one<{ plateNo: string; ownerStaffNo: number | null; status: string }>('SELECT plate_no, owner_staff_no, status FROM hrms_vehicles WHERE id = ?', [d.vehicleId])
      if (!v) throw new AppError('That vehicle is not registered.', 422)
      if (await one("SELECT id FROM hrms_vehicle_passes WHERE vehicle_id = ? AND status = 'ACTIVE' AND (valid_until IS NULL OR valid_until >= CURDATE())", [d.vehicleId]))
        throw new AppError('This vehicle already has a valid pass. Revoke it first.', 409)
      plate = v.plateNo
    }
    if (d.staffNo) await requireStaff(d.staffNo)
    const { id, passNo } = await withTransaction(async (conn) => {
      const passNo = await nextPassNo(d.category, conn)
      const id = await insert(
        'hrms_vehicle_passes',
        {
          passNo,
          category: d.category,
          vehicleId: d.vehicleId,
          staffNo: d.category === 'PERSONAL' ? d.staffNo : null,
          buyerName: d.category === 'COMMERCIAL' ? d.buyerName : null,
          buyerPhone: d.category === 'COMMERCIAL' ? d.buyerPhone : null,
          buyerOrg: d.category === 'COMMERCIAL' ? d.buyerOrg : null,
          plateNo: plate,
          amount: d.amount,
          issuedAt: d.issuedAt,
          validUntil: d.validUntil,
          remarks: d.remarks,
          createdBy: c.get('user').id,
        },
        conn,
      )
      return { id, passNo }
    })
    if (d.category === 'PERSONAL' && d.staffNo)
      inbox({
        staffNo: d.staffNo,
        category: 'VEHICLE',
        priority: 'IMPORTANT',
        title: `Your UCC vehicle pass ${passNo} has been issued`,
        message: `A campus vehicle pass (${passNo}) has been issued for ${plate}${d.validUntil ? `, valid until ${d.validUntil}` : ''}. Display it on your vehicle while on campus.`,
        link: '/portal/vehicles',
        linkLabel: 'See my vehicles',
      })
    audit(c.get('user'), 'create', 'vehicle', d.vehicleId ?? 0, `Issued ${d.category.toLowerCase()} vehicle pass ${passNo} (${plate})`)
    return c.json({ id, passNo }, 201)
  })
  .post('/passes/:id/revoke', manage, async (c) => {
    const id = parseId(c.req.param('id'))
    const r = await exec("UPDATE hrms_vehicle_passes SET status = 'REVOKED' WHERE id = ? AND status = 'ACTIVE'", [id])
    if (!r.affectedRows) throw new AppError('Only an active pass can be revoked.', 409)
    audit(c.get('user'), 'update', 'vehicle', 0, `Revoked vehicle pass #${id}`)
    return c.json({ ok: true })
  })

  // ------------------------------------------------------------ Vehicles
  .get('/', view, async (c) => {
    const q = c.req.query()
    const { page, pageSize, limit, offset } = paging(q, 25)
    const where = ['1 = 1']
    const params: Array<unknown> = []
    if (q.type) (where.push('v.vehicle_type = ?'), params.push(q.type))
    if (q.status) (where.push('v.status = ?'), params.push(q.status))
    if (q.q) (where.push(`(v.plate_no LIKE ? OR v.make LIKE ? OR v.model LIKE ? OR v.owner_name LIKE ? OR v.chassis_no LIKE ? OR ${nameSql()} LIKE ? OR v.owner_staff_no LIKE ?)`), params.push(...Array(7).fill(like(q.q))))
    const from = `FROM hrms_vehicles v LEFT JOIN staff s ON s.staff_no = v.owner_staff_no WHERE ${where.join(' AND ')}`
    const [data, total] = await Promise.all([
      rows(`SELECT ${VEHICLE_COLUMNS}, ${nameSql()} AS owner_full_name, ${VEHICLE_EXTRAS} ${from} ORDER BY v.status = 'INACTIVE' DESC, v.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]),
      scalar(`SELECT COUNT(*) ${from}`, params),
    ])
    return c.json({ data, total, page, pageSize })
  })
  .post('/', edit, validate('json', vehicleSchema), async (c) => {
    const d = c.req.valid('json')
    if (d.ownerStaffNo) await requireStaff(d.ownerStaffNo)
    if (await one('SELECT id FROM hrms_vehicles WHERE plate_no = ?', [d.plateNo])) throw new AppError(`${d.plateNo} is already registered.`, 409)
    const id = await insert('hrms_vehicles', { ...d, applicationDate: d.applicationDate ?? new Date().toISOString().slice(0, 10), source: 'ADMIN', createdBy: c.get('user').id })
    audit(c.get('user'), 'create', 'vehicle', id, `Registered vehicle ${d.plateNo}${d.ownerStaffNo ? ` for staff ${d.ownerStaffNo}` : ''}`)
    return c.json({ id }, 201)
  })
  .put('/:id', edit, validate('json', vehicleSchema), async (c) => {
    const id = parseId(c.req.param('id'))
    const d = c.req.valid('json')
    if (!(await one('SELECT id FROM hrms_vehicles WHERE id = ?', [id]))) throw notFound('Vehicle')
    if (d.ownerStaffNo) await requireStaff(d.ownerStaffNo)
    if (await one('SELECT id FROM hrms_vehicles WHERE plate_no = ? AND id <> ?', [d.plateNo, id])) throw new AppError(`${d.plateNo} is already registered.`, 409)
    await exec(
      `UPDATE hrms_vehicles SET vehicle_type = ?, make = ?, model = ?, plate_no = ?, engine_capacity = ?, chassis_no = ?, color = ?, registration_date = ?,
              description = ?, owner_name = ?, application_date = ?, status = ?, owner_staff_no = ? WHERE id = ?`,
      [d.vehicleType, d.make, d.model, d.plateNo, d.engineCapacity, d.chassisNo, d.color, d.registrationDate, d.description, d.ownerName, d.applicationDate, d.status, d.ownerStaffNo, id],
    )
    audit(c.get('user'), 'update', 'vehicle', id, `Updated vehicle ${d.plateNo} (${d.status.toLowerCase()})`)
    return c.json({ id })
  })
  .delete('/:id', manage, async (c) => {
    const id = parseId(c.req.param('id'))
    const v = await one<{ plateNo: string }>('SELECT plate_no FROM hrms_vehicles WHERE id = ?', [id])
    if (!v) throw notFound('Vehicle')
    if (await one('SELECT id FROM hrms_vehicle_passes WHERE vehicle_id = ?', [id])) throw new AppError('Passes were issued for this vehicle; mark it inactive instead.', 409)
    await withTransaction(async (conn) => {
      await exec('DELETE FROM hrms_vehicle_inspections WHERE vehicle_id = ?', [id], conn)
      await exec('DELETE FROM hrms_vehicles WHERE id = ?', [id], conn)
    })
    audit(c.get('user'), 'delete', 'vehicle', id, `Deleted vehicle ${v.plateNo}`)
    return c.json({ ok: true })
  })
  .post('/:id/inspection', edit, validate('json', inspectionScheduleSchema.omit({ vehicleId: true })), async (c) => {
    const id = parseId(c.req.param('id'))
    const d = c.req.valid('json')
    const v = await one<{ ownerStaffNo: number | null; plateNo: string; make: string | null; model: string | null }>('SELECT owner_staff_no, plate_no, make, model FROM hrms_vehicles WHERE id = ?', [id])
    if (!v) throw notFound('Vehicle')
    if (await one(`SELECT id FROM hrms_vehicle_inspections WHERE vehicle_id = ? AND status IN ${OPEN}`, [id])) throw new AppError('This vehicle already has an inspection in progress.', 409)
    const iid = await insert('hrms_vehicle_inspections', { vehicleId: id, scheduledDate: d.scheduledDate, docsDue: d.docsDue, createdBy: c.get('user').id })
    tellStaged(v, d.docsDue, d.scheduledDate)
    audit(c.get('user'), 'create', 'vehicle', id, `Scheduled an inspection of ${v.plateNo}${d.scheduledDate ? ` for ${d.scheduledDate}` : ''}`)
    return c.json({ id: iid }, 201)
  })
