import type { RecoveryAlert } from './email-recovery'
import { notify } from './messaging'
import { exec } from './db'

export function recoveryAlertSender(
  deliver = notify,
  record = async (staffNo: number, summary: string) => {
    await exec(
      "INSERT INTO hrms_audit_logs (action,entity,entity_id,summary) VALUES ('warning','email_recovery',?,?)",
      [staffNo, summary],
    )
  },
) {
  return async (alert: RecoveryAlert) => {
    const message =
      'UCC security notice: Five password recovery attempts used an email that did not match your staff number within 15 minutes. No reset code was sent for these attempts and your password was not changed by them. If this was not you, contact MIS-DICTS.'
    // Separate calls ensure a failed SMS channel cannot prevent the email alert.
    const results = await Promise.allSettled([
      deliver({
        kind: 'email_recovery_alert',
        key: alert.key,
        staffNo: alert.staffNo,
        phone: alert.phone,
        sms: message,
      }),
      deliver({
        kind: 'email_recovery_alert',
        key: alert.key,
        staffNo: alert.staffNo,
        email: alert.email,
        subject: 'UCC: Unsuccessful password recovery attempts',
        text: message,
      }),
    ])
    const status = (index: number) => {
      const result = results[index]!
      return result.status === 'fulfilled' ? (result.value[0]?.status ?? 'failed') : 'failed'
    }
    await record(
      alert.staffNo,
      `Password recovery security alert for staff number ${alert.staffNo} after five mismatches. Registered phone SMS: ${status(0)}; registered institutional email: ${status(1)}.`,
    )
  }
}
