// Support request categories (staff_request.category). Helpdesk & Support
// offers the HELPDESK ones; Eduroam & Wi-Fi and Counselling have their own
// pages. "IT" is the older catch-all, kept for requests raised before.

export const HELPDESK_CATEGORIES = [
  { code: 'DATA_CORRECTION', label: 'Data correction', hint: 'Something in your HR record is wrong: name, date of birth, rank, bank, relatives…' },
  { code: 'FINANCE_XPAY', label: 'Finance & XPay', hint: 'Salary, deductions, payslips and XPay access.' },
  { code: 'ZOOM', label: 'Zoom account support', hint: 'University Zoom licences, sign-in and meetings.' },
  { code: 'GOOGLE', label: 'Google account support', hint: 'UCC email, Google Drive and Workspace sign-in.' },
  { code: 'INTERNET', label: 'Internet & Wi-Fi support', hint: 'Office network points, campus Wi-Fi and connectivity.' },
  { code: 'HARDWARE', label: 'Hardware support', hint: 'Computers, printers, projectors and other devices.' },
  { code: 'SOFTWARE', label: 'Software support', hint: 'Installations, licences and University systems.' },
  { code: 'HR', label: 'Human Resource support', hint: 'Enquiries for the Directorate of Human Resource.' },
  { code: 'ESTATE', label: 'Estate & repairs support', hint: 'Offices, bungalows, plumbing, electrical and other repairs.' },
  { code: 'AUDIT', label: 'Audit & inspection support', hint: 'Queries for the Directorate of Internal Audit.' },
] as const

export type HelpdeskCategory = (typeof HELPDESK_CATEGORIES)[number]['code']

export const HELPDESK_CODES = HELPDESK_CATEGORIES.map((c) => c.code) as ReadonlyArray<string>

export const SERVICE_CATEGORY_CODES = ['IT', 'EDUROAM', 'COUNSELLING', ...HELPDESK_CATEGORIES.map((c) => c.code)] as const

export const SUPPORT_LABELS: Record<string, string> = {
  IT: 'Helpdesk (general)',
  EDUROAM: 'Eduroam & Wi-Fi',
  COUNSELLING: 'Counselling',
  ...Object.fromEntries(HELPDESK_CATEGORIES.map((c) => [c.code, c.label])),
}

/** Parts of the record a staff member can ask to have corrected. */
export const DATA_FIELDS = [
  'Name (spelling or order)',
  'Title',
  'Date of birth',
  'Gender',
  'Marital status',
  'Phone number',
  'Personal email address',
  'Residential or postal address',
  'Hometown / region',
  'Ghana Card number',
  'SSNIT number',
  'Bank account',
  'First appointment date',
  'Current rank / designation',
  'Grade / salary scale',
  'Unit / department',
  'Qualifications',
  'Relatives / next of kin',
  'Leave records',
  'Other',
] as const
