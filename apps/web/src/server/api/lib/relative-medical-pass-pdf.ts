import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import type { RelativeMedicalPass } from '#/lib/relative-medical-pass'
import { date, genderLabel } from '#/lib/format'
import { statusLabel } from '#/lib/labels'
import { EMAIL_LOGO_BASE64 } from './email-logo'
import { PDF_FONT_BASE64 } from './pdf-font'

/** One actual business-card-sized PDF page: 85 × 55 mm, with no A4 surround. */
export async function relativeMedicalPassPdf(data: RelativeMedicalPass) {
  const doc = await PDFDocument.create()
  doc.setTitle(`Medical pass – ${data.relative.code}`)
  doc.setAuthor('University of Cape Coast')
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(PDF_FONT_BASE64, { subset: true })
  const crest = await doc.embedPng(EMAIL_LOGO_BASE64)
  const width = (85 * 72) / 25.4,
    height = (55 * 72) / 25.4
  const page = doc.addPage([width, height])
  const navy = rgb(23 / 255, 37 / 255, 84 / 255),
    pink = rgb(0.99, 0.93, 0.96),
    muted = rgb(0.35, 0.39, 0.46)
  const text = (value: string, x: number, top: number, size: number, maxWidth: number, color = navy) => {
    const clean = value.replace(/[\r\n\t]+/g, ' ')
    const actual = Math.min(size, maxWidth / Math.max(font.widthOfTextAtSize(clean, 1), 1))
    page.drawText(clean, { x, y: height - top - actual, size: actual, font, color })
  }
  const name = (value: string, top: number, size: number, maxWidth: number) => {
    const words = value.trim().split(/\s+/)
    if (font.widthOfTextAtSize(value, size) <= maxWidth) {
      text(value, 11, top, size, maxWidth)
      return
    }
    // Use two balanced lines for long names, preserving every character.
    let split = 1,
      best = Infinity
    for (let i = 1; i < words.length; i++) {
      const longest = Math.max(
        font.widthOfTextAtSize(words.slice(0, i).join(' '), size),
        font.widthOfTextAtSize(words.slice(i).join(' '), size),
      )
      if (longest < best) {
        best = longest
        split = i
      }
    }
    text(words.slice(0, split).join(' '), 11, top, size, maxWidth)
    if (words.length > 1) text(words.slice(split).join(' '), 11, top + size + 1, size, maxWidth)
  }
  page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(1, 1, 1), borderColor: navy, borderWidth: 0.5 })
  page.drawRectangle({ x: 0, y: height - 34, width, height: 34, color: navy })
  page.drawImage(crest, { x: 10, y: height - 29, width: 20, height: 23 })
  text('UNIVERSITY OF CAPE COAST', 37, 7, 5.8, 170, rgb(1, 1, 1))
  text('University Hospital', 37, 16, 11, 170, rgb(1, 1, 1))
  // Medical cross, rendered as vectors for crisp printing.
  page.drawRectangle({ x: width - 21, y: height - 24, width: 4, height: 14, color: pink })
  page.drawRectangle({ x: width - 26, y: height - 19, width: 14, height: 4, color: pink })
  page.drawRectangle({ x: 0, y: height - 51, width, height: 17, color: pink })
  text('RELATIVE MEDICAL PASS', 11, 39, 6.6, 115)
  text(data.relative.code, width - 100, 37, 9, 89)
  name(data.relative.name, 56, 10.5, width - 22)
  const fields = [
    ['Relationship', statusLabel(data.relative.relation ?? '') || '—'],
    ['Date of birth', date(data.relative.dob)],
    ['Gender', genderLabel(data.relative.gender)],
  ]
  fields.forEach(([label, value], index) => {
    const x = 11 + index * 77
    text(label!, x, 82, 5.8, 70, muted)
    text(value!, x, 91, 7.4, 70)
  })
  page.drawLine({
    start: { x: 11, y: height - 105 },
    end: { x: width - 11, y: height - 105 },
    color: rgb(0.85, 0.87, 0.91),
    thickness: 0.5,
  })
  text(`Staff member · ${data.staff.staffNo}`, 11, 109, 5.8, width - 22, muted)
  name(data.staff.name, 118, 7.7, width - 22)
  text('Present at reception. Eligibility confirmed by the hospital.', 11, 140, 5.2, width - 22, muted)
  text(`UCC HRMS  ·  ${date(data.generatedAt.slice(0, 10))}`, 11, 148, 4.8, width - 22, muted)
  return doc.save()
}
