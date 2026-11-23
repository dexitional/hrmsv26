// A staff member's vehicles in the portal: registrations, inspections staged
// for them (they upload road-worthiness and insurance proof) and their passes.
//   GET  /api/portal/vehicles
//   POST /api/portal/vehicles             register a vehicle (inactive until HR approves or it passes inspection)
//   PUT  /api/portal/vehicles/:id         change a registration that is still pending
//   POST /api/portal/vehicles/inspections/:id/documents   { roadworthyDoc, insuranceDoc }
import { Hono } from 'hono'
import { inspectionDocsSchema, vehicleSchema } from '#/lib/schemas'
import { audit } from '../lib/audit'
import { exec, insert, one, rows } from '../lib/db'
import { AppError, notFound } from '../lib/errors'
import { requireStaffUser } from '../lib/portal'
import { validate } from '../lib/validate'
import { VEHICLE_COLUMNS, VEHICLE_EXTRAS } from './vehicles'

const say = (me: { fullName: string; staffNo: number }, what: string) => `Staff portal: ${me.fullName} (${me.staffNo}) ${what}`

export const portalVehiclesRoute = new Hono()
  .use(requireStaffUser)

  .get('/', async (c) => {
    const me = c.get('staff')
    const [vehicles, inspections, passes] = await Promise.all([
      rows(`SELECT ${VEHICLE_COLUMNS}, ${VEHICLE_EXTRAS} FROM hrms_vehicles v WHERE v.owner_staff_no = ? ORDER BY v.id DESC`, [me.staffNo]),
      rows(
        `SELECT i.id, i.vehicle_id, v.plate_no, v.make, v.model, x.title AS exercise_title, NULLIF(i.scheduled_date, '0000-00-00') AS scheduled_date,
                NULLIF(i.docs_due, '0000-00-00') AS docs_due, i.roadworthy_doc, i.insurance_doc, i.docs_submitted_at, i.docs_status, i.pass_no,
                i.inspected_at, i.inspected_by, i.remarks, i.verdict, i.status, i.created_at
           FROM hrms_vehicle_inspections i JOIN hrms_vehicles v ON v.id = i.vehicle_id LEFT JOIN hrms_inspection_exercises x ON x.id = i.exercise_id
          WHERE v.owner_staff_no = ? AND i.status <> 'CANCELLED' ORDER BY i.id DESC`,
        [me.staffNo],
      ),
      rows(
        `SELECT p.id, p.pass_no, p.category, COALESCE(v.plate_no, p.plate_no) AS plate_no, p.issued_at, p.valid_until,
                IF(p.status = 'ACTIVE' AND p.valid_until < CURDATE(), 'EXPIRED', p.status) AS status
           FROM hrms_vehicle_passes p LEFT JOIN hrms_vehicles v ON v.id = p.vehicle_id
          WHERE p.staff_no = ? OR v.owner_staff_no = ? ORDER BY p.id DESC`,
        [me.staffNo, me.staffNo],
      ),
    ])
    return c.json({ vehicles, inspections, passes })
  })
  .post('/', validate('json', vehicleSchema), async (c) => {
    const me = c.get('staff')
    const d = c.req.valid('json')
    if (await one('SELECT id FROM hrms_vehicles WHERE plate_no = ?', [d.plateNo])) throw new AppError(`${d.plateNo} is already registered. Contact the Directorate of Human Resource if it is yours.`, 409)
    const pending = await one<{ n: number }>("SELECT COUNT(*) AS n FROM hrms_vehicles WHERE owner_staff_no = ? AND status = 'INACTIVE'", [me.staffNo])
    if (Number(pending?.n ?? 0) >= 5) throw new AppError('You have 5 registrations waiting for HR. Please wait for them first.', 429)
    const id = await insert('hrms_vehicles', {
      ...d,
      status: 'INACTIVE',
      ownerStaffNo: me.staffNo,
      applicationDate: new Date().toISOString().slice(0, 10),
      source: 'PORTAL',
    })
    audit(null, 'create', 'vehicle', id, say(me, `registered vehicle ${d.plateNo}`))
    return c.json({ id }, 201)
  })
  .put('/:id', validate('json', vehicleSchema), async (c) => {
    const me = c.get('staff')
    const id = Number(c.req.param('id'))
    const d = c.req.valid('json')
    const v = await one<{ status: string }>('SELECT status FROM hrms_vehicles WHERE id = ? AND owner_staff_no = ?', [id, me.staffNo])
    if (!v) throw notFound('Vehicle')
    if (v.status !== 'INACTIVE') throw new AppError('This vehicle has been approved; ask HR to change its details.', 409)
    if (await one('SELECT id FROM hrms_vehicles WHERE plate_no = ? AND id <> ?', [d.plateNo, id])) throw new AppError(`${d.plateNo} is already registered.`, 409)
    await exec(
      `UPDATE hrms_vehicles SET vehicle_type = ?, make = ?, model = ?, plate_no = ?, engine_capacity = ?, chassis_no = ?, color = ?, registration_date = ?,
              description = ?, owner_name = ? WHERE id = ? AND owner_staff_no = ? AND status = 'INACTIVE'`,
      [d.vehicleType, d.make, d.model, d.plateNo, d.engineCapacity, d.chassisNo, d.color, d.registrationDate, d.description, d.ownerName, id, me.staffNo],
    )
    audit(null, 'update', 'vehicle', id, say(me, `updated their vehicle registration ${d.plateNo}`))
    return c.json({ id })
  })
  .post('/inspections/:id/documents', validate('json', inspectionDocsSchema), async (c) => {
    const me = c.get('staff')
    const id = Number(c.req.param('id'))
    const d = c.req.valid('json')
    const i = await one<{ status: string; plateNo: string }>(
      'SELECT i.status, v.plate_no FROM hrms_vehicle_inspections i JOIN hrms_vehicles v ON v.id = i.vehicle_id WHERE i.id = ? AND v.owner_staff_no = ?',
      [id, me.staffNo],
    )
    if (!i) throw notFound('Inspection')
    if (!['STAGED', 'DOCS_SUBMITTED'].includes(i.status)) throw new AppError('This inspection is closed.', 409)
    await exec(
      "UPDATE hrms_vehicle_inspections SET roadworthy_doc = ?, insurance_doc = ?, docs_submitted_at = NOW(), docs_status = 'PENDING', status = 'DOCS_SUBMITTED' WHERE id = ?",
      [d.roadworthyDoc, d.insuranceDoc, id],
    )
    audit(null, 'update', 'vehicle', id, say(me, `uploaded inspection documents for ${i.plateNo}`))
    return c.json({ ok: true })
  })
