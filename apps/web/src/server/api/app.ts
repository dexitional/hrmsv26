import { emailRecoveryRoute } from './modules/email-recovery'
// The Hono app, mounted at /api/* by routes/api/$.ts (which strips the
// prefix before calling .fetch()).
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { errorHandler } from './lib/errors'
import { rateLimit } from './lib/rate-limit'
import { sameOriginOnly } from './lib/same-origin'
import { authRoute } from './modules/auth'
import { dashboardRoute } from './modules/dashboard'
import { dobRoute } from './modules/dob'
import { elevationRoute } from './modules/elevation'
import { filesRoute } from './modules/files'
import { jobsRoute } from './modules/jobs'
import { leaveRoute } from './modules/leave'
import { lookupsRoute } from './modules/lookups'
import { nssRoute } from './modules/nss'
import { positionsRoute } from './modules/positions'
import { scalesRoute } from './modules/scales'
import { staffRoute } from './modules/staff'
import { transfersRoute } from './modules/transfers'
import { unitsRoute } from './modules/units'
import { usersRoute } from './modules/users'
import { auditRoute } from './modules/audit'
import { disciplinaryRoute } from './modules/disciplinary'
import { promotionsRoute } from './modules/promotions'
import { staffRecordsRoute } from './modules/staff-records'
import { studyRoute } from './modules/study'
import { notificationsRoute } from './modules/notifications'
import { circularsRoute } from './modules/circulars'
import { portalRoute } from './modules/portal'
import { portalAuthRoute } from './modules/portal-auth'
import { portalManageRoute } from './modules/portal-manage'
import { portalProcurementRoute } from './modules/portal-procurement'
import { portalInboxRoute } from './modules/portal-inbox'
import { portalVehiclesRoute } from './modules/portal-vehicles'
import { portalCvRoute } from './modules/portal-cv'
import { portalAccommodationRoute } from './modules/portal-accommodation'
import { accommodationRoute } from './modules/accommodation'
import { portalNominationsRoute } from './modules/portal-nominations'
import { nominationsRoute } from './modules/nominations'
import { vehiclesRoute } from './modules/vehicles'
import { portalWirelessRoute } from './modules/portal-wireless'
import { portalPayslipsRoute } from './modules/portal-payslips'
import { payslipsRoute } from './modules/payslips'
import { serviceDeskRoute } from './modules/service-desk'
import { startScheduler } from '#/server/jobs'
import { forgetPortalUsers } from '#/server/portal-session-core'

const app = new Hono()

app.onError(errorHandler)
app.use('*', sameOriginOnly)
// A successful admin-side change (staff, placements, unit heads, positions,
// approvers, procurement) may change who a portal user is or what they may
// do: drop this worker's cached portal users (portal-session-core.ts).
app.use('*', async (c, next) => {
  await next()
  const path = c.req.path
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && c.res.status < 400 && (!path.startsWith('/portal') || path.startsWith('/portal/manage'))) {
    forgetPortalUsers()
  }
})
app.get('/health', (c) => c.json({ ok: true }))

// Browsers report what the Content-Security-Policy (report-only for now, see
// vite.config.ts) would have blocked. Logged in production so the policy can
// be tightened and then enforced without breaking pages.
app.post(
  '/csp-report',
  rateLimit('csp-report', 30, 60),
  bodyLimit({ maxSize: 8 * 1024, onError: (c) => c.body(null, 413) }),
  async (c) => {
    if (process.env.NODE_ENV === 'production') {
      const report = await c.req.text().catch(() => '')
      console.warn('CSP report:', report.replace(/\s+/g, ' ').slice(0, 2000))
    }
    return c.body(null, 204)
  },
)

app.route('/auth/recovery', emailRecoveryRoute)
app.route('/auth', authRoute)
app.route('/files', filesRoute)
app.route('/lookups', lookupsRoute)
app.route('/dashboard', dashboardRoute)
app.route('/staff', staffRoute)
app.route('/scales', scalesRoute)
app.route('/units', unitsRoute)
app.route('/jobs', jobsRoute)
app.route('/positions', positionsRoute)
app.route('/dob', dobRoute)
app.route('/leave', leaveRoute)
app.route('/elevation', elevationRoute)
app.route('/transfers', transfersRoute)
app.route('/nss', nssRoute)
app.route('/staff-records', staffRecordsRoute)
app.route('/disciplinary', disciplinaryRoute)
app.route('/study', studyRoute)
app.route('/promotions', promotionsRoute)
app.route('/circulars', circularsRoute)
app.route('/service-desk', serviceDeskRoute)
app.route('/payslips', payslipsRoute)
app.route('/vehicles', vehiclesRoute)
app.route('/accommodation', accommodationRoute)
app.route('/nominations', nominationsRoute)
// Staff portal. Sign-in and management are mounted before the staff
// services, whose sign-in check covers everything else under /portal.
app.route('/portal/auth', portalAuthRoute)
app.route('/portal/manage/procurement', portalProcurementRoute)
app.route('/portal/manage', portalManageRoute)
app.route('/portal/payslips', portalPayslipsRoute)
app.route('/portal/wireless', portalWirelessRoute)
app.route('/portal/inbox', portalInboxRoute)
app.route('/portal/vehicles', portalVehiclesRoute)
app.route('/portal/cv', portalCvRoute)
app.route('/portal/accommodation', portalAccommodationRoute)
app.route('/portal/nominations', portalNominationsRoute)
app.route('/portal', portalRoute)
app.route('/notifications', notificationsRoute)
app.route('/users', usersRoute)
app.route('/audit', auditRoute)

app.notFound((c) => c.json({ error: 'Not found' }, 404))

// Scheduled notifications (leave ending, reminders, birthdays, national service).
startScheduler()

export { app as apiApp }
