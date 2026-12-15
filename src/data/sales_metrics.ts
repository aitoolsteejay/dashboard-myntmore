import type { CompanyMetric } from './company_metrics'
import { MEETING_TRACKERS, meetingTrackerFields } from './meetingTrackers'

// Sales & Outreach metric catalog. Ids/labels mirror the inputs on SalesPage.tsx
// (the source of truth for what each SO## field means). Each section maps to one
// jsonb column of sales_weekly_data. Rates (type 'percentage') are persisted per
// week by SalesPage's DERIVED_FIELDS and recomputed from summed raw fields for
// any multi-week view (see utils/salesRates.ts).

// Each section can be switched off by an admin (Settings → Sales Sections). The id is what is stored
// in `sales_section_settings`; `key` is the jsonb column the section's numbers live in (the two
// cold-email sections share one column, so the key alone cannot identify a section).
export type SalesSectionId =
  | 'tj_outreach' | 'jahnvi_outreach' | 'shirin_outreach' | 'cold_email_waalaxy' | 'cold_emailing'
  | 'enwil_meetings' | 'tejas_meetings' | 'meeting_tracker' | 'aha_moments'

export interface SalesSection {
  id: SalesSectionId
  key: 'tj_outreach' | 'jahnvi_outreach' | 'shirin_outreach' | 'cold_email' | 'enwil_meetings' | 'tejas_meetings' | 'meeting_tracker' | 'aha_moments'
  title: string
  metrics: CompanyMetric[]
}

const n = (id: string, name: string, extra: Partial<CompanyMetric> = {}): CompanyMetric => ({ id, name, type: 'number', ...extra })
// Free-text fields on the entry page (who was targeted) — not numbers.
const t = (id: string, name: string): CompanyMetric => ({ id, name, type: 'textarea' })
const p = (id: string, name: string): CompanyMetric => ({ id, name, type: 'percentage' })

export const SALES_SECTIONS: SalesSection[] = [
  {
    id: 'tj_outreach', key: 'tj_outreach', title: 'TJ Outreach',
    metrics: [
      t('SO01', 'ICP Targeted This Week'), n('SO02', 'Conn Requests Sent'), n('SO03', 'Accepted Invitations'),
      p('SO04', 'Acceptance Rate'), n('SO05', 'Answered Messages'), p('SO06', 'Response Rate'),
      n('SO07', 'Hot Leads'), n('SO08', 'Negative Replies'), n('SO09', 'Meetings Booked'),
    ],
  },
  {
    id: 'jahnvi_outreach', key: 'jahnvi_outreach', title: 'Jahnvi Outreach',
    metrics: [
      t('SO10', 'ICP Targeted This Week'), n('SO11', 'Conn Requests Sent'), n('SO12', 'Accepted Invitations'),
      p('SO13', 'Acceptance Rate'), n('SO14', 'Answered Messages'), p('SO15', 'Response Rate'),
      n('SO16', 'Hot Leads'), n('SO17', 'Negative Replies'),
    ],
  },
  {
    id: 'shirin_outreach', key: 'shirin_outreach', title: 'Shirin Outreach',
    metrics: [
      t('SO18', 'InMail ICP Targeted'), n('SO19', 'InMails Sent'), n('SO20', 'InMails Accepted'),
      p('SO21', 'InMail Acceptance Rate'), n('SO22', 'LinkedIn Conn Requests Sent'), n('SO23', 'LinkedIn Accepted'),
      p('SO24', 'LinkedIn Acceptance Rate'), n('SO25', 'Answered Messages'), p('SO26', 'Response Rate'),
      n('SO27', 'Hot Leads'), n('SO28', 'Negative Replies'),
    ],
  },
  {
    id: 'cold_email_waalaxy', key: 'cold_email', title: 'Cold Email (Waalaxy)',
    metrics: [
      n('SO29', 'Emails Sent'), n('SO30', 'Emails Opened'), p('SO31', 'Open Rate'),
      n('SO32', 'Replies Received'), n('SO33', 'Positive Replies (Hot Leads)'), n('SO34', 'Negative Replies'),
      p('SO35', 'Response Rate'),
    ],
  },
  {
    id: 'cold_emailing', key: 'cold_email', title: 'Cold Emailing',
    metrics: [
      n('SO50', 'Emails Sent (Week)', { hasTarget: true }), n('SO51', 'Replies', { hasTarget: true }),
      p('SO52', 'Reply Rate'), n('SO53', 'Positive Replies', { hasTarget: true }),
      p('SO54', 'Positive Reply Rate'), n('SO55', 'Replied with OOO', { hasTarget: true }),
      n('SO56', 'Meetings Booked', { hasTarget: true }),
      n('SO57', 'Targets Achieved - 32000', { hasTarget: true }),
    ],
  },
  {
    // Whole-company totals, filled automatically from the Enwil and Tejas trackers (see meetingTrackers.ts).
    id: 'meeting_tracker', key: 'meeting_tracker', title: 'Meeting Tracker (Company Total)',
    metrics: [
      n('SO36', 'Booked via LinkedIn'), n('SO37', 'Booked via Cold Email'), n('SO38', 'Booked via Referral'),
      n('SO39', 'Booked via Other'), n('SO56', 'Booked via Website | AI'), n('SO57', 'Booked via WA'), n('SO58', 'Booked via TJ'),
      n('SO40', 'Total Meetings Booked'),
      n('SO41', 'Meetings Completed'), n('SO42', 'No-Show / Rescheduled'), p('SO43', 'Completion Rate'),
      n('SO44', 'Proposals Sent'), n('SO45', 'Follow-ups Sent'), n('SO46', 'Conversions (New Clients)'),
      p('SO47', 'Conversion Rate'), n('SO48', 'Average Deal Size', { unit: '₹' }), n('SO49', 'Total Revenue Closed', { unit: '₹' }),
    ],
  },
  ...MEETING_TRACKERS.map(cfg => ({
    id: cfg.key,
    key: cfg.key,
    title: cfg.title,
    metrics: meetingTrackerFields(cfg).map(f =>
      f.kind === 'rate' ? p(f.id, f.label) : n(f.id, f.label, f.unit ? { unit: f.unit } : {})),
  })),
  {
    id: 'aha_moments', key: 'aha_moments', title: 'Aha Moments',
    metrics: [
      n('SO59', 'Content Aha Moments', { hasTarget: true }),
      n('SO60', 'Lead Gen Aha Moments', { hasTarget: true }),
    ],
  },
]

// What the admin switches list, in the order they appear on the Sales entry page.
export const SALES_SECTION_TOGGLES: { id: SalesSectionId; label: string; note: string }[] = [
  { id: 'tj_outreach', label: 'TJ Outreach', note: 'Tejas’s own LinkedIn outreach numbers' },
  { id: 'jahnvi_outreach', label: 'Jahnvi (JJ) Outreach', note: 'Jahnvi’s connection-request outreach' },
  { id: 'shirin_outreach', label: 'Shirin Outreach (InMail + LinkedIn)', note: 'Shirin’s InMail and connection-request outreach' },
  { id: 'cold_email_waalaxy', label: 'Cold Email — Waalaxy (Myntmore Internal)', note: 'Emails sent, opened and replied via Waalaxy' },
  { id: 'cold_emailing', label: 'Cold Emailing', note: 'Weekly cold-email counts (the only section with targets)' },
  { id: 'meeting_tracker', label: 'Meeting Tracker (Company Total)', note: 'Filled automatically from Enwil + Tejas' },
  { id: 'enwil_meetings', label: 'Enwil Meetings', note: 'Enwil’s meetings by source; feeds the Company Total' },
  { id: 'tejas_meetings', label: 'Tejas Meetings', note: 'Tejas’s meetings by source; feeds the Company Total' },
  { id: 'aha_moments', label: 'Aha Moments', note: 'Weekly Content & Lead Gen Aha Moments counts (default target 2/month)' },
]
