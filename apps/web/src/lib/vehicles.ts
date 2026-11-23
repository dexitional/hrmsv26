// Staff vehicles: labels shared by the admin, the portal and the server.
export const VEHICLE_TYPES = ['CAR', 'MOTOR', 'BICYCLE', 'OTHER'] as const
export const VEHICLE_TYPE_LABELS: Record<string, string> = { CAR: 'Car', MOTOR: 'Motorbike', BICYCLE: 'Bicycle', OTHER: 'Other' }
export const VEHICLE_STATUSES = ['ACTIVE', 'INACTIVE'] as const

/** An inspection's progress. */
export const INSPECTION_STATUS_LABELS: Record<string, string> = {
  STAGED: 'Awaiting documents',
  DOCS_SUBMITTED: 'Documents submitted',
  INSPECTED: 'Inspected',
  CANCELLED: 'Cancelled',
}
export const DOCS_STATUS_LABELS: Record<string, string> = { PENDING: 'Not verified', VERIFIED: 'Verified', REJECTED: 'Rejected' }
export const VERDICT_LABELS: Record<string, string> = { PENDING: 'Pending', PASSED: 'Passed', FAILED: 'Failed' }

export const PASS_CATEGORIES = ['PERSONAL', 'COMMERCIAL'] as const
export const PASS_CATEGORY_LABELS: Record<string, string> = { PERSONAL: 'Personal (staff)', COMMERCIAL: 'Commercial' }
