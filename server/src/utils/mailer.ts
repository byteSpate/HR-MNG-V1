import { readFile } from "node:fs/promises"
import path from "node:path"

import nodemailer, { type Transporter } from "nodemailer"

import { env } from "../config/env"
import prisma from "../config/prisma"
import { LOGO_CID } from "../templates/email"

/**
 * The one place mail leaves this server.
 *
 * Recording is inside this function rather than beside it: there is one way
 * to send mail and it always produces an `EmailDispatch` row, so no caller
 * can send something the log does not know about. Same reasoning as the
 * single PrismaClient.
 *
 * With no `SMTP_HOST` configured, mail is logged to the console instead of
 * sent — a deliberate dev-mode fallback, not a bug. The dispatch row is still
 * written, so the log is exercisable without an SMTP account.
 */

/** Every kind of email this system sends. The schema comment points here. */
export type DispatchKind =
  | "PASSWORD_RESET"
  | "PASSWORD_CHANGED"
  | "CREDENTIALS"
  // Three, because changing an address takes three messages: the old inbox is
  // asked to approve, the new inbox is asked to confirm, and both are told
  // once it is done. `EMAIL_CHANGE_CODE` was the placeholder name for the
  // second; it carries a link rather than a code, and nothing had ever emitted
  // it, so it was renamed rather than left misdescribing the email.
  | "EMAIL_CHANGE_WARNING"
  | "EMAIL_CHANGE_CONFIRM"
  | "EMAIL_CHANGED"
  | "ATTENDANCE_DIGEST"
  | "MISSING_CHECKOUT"
  | "PAYSLIP"
  | "LEAVE_REQUESTED"
  | "LEAVE_DECIDED"
  // Two, because the two decisions are not symmetric: approvals are grouped
  // per employee and sent once per sweep, rejections are one email per claim
  // carrying that claim's own reason. `EXPENSE_DECIDED` covered both and is
  // gone — see `docs/adr/0004`.
  | "EXPENSE_APPROVED"
  | "EXPENSE_REJECTED"
  | "PAYROLL_SUBMITTED"
  | "ASSET_REQUEST_DECIDED"
  | "NATIONAL_ID_CHANGE_DECIDED"
  | "SETTLEMENT_STATEMENT"
  // One email per person per day at 00:01, meetings and tasks together, and
  // one straight away when a meeting they attend is added, moved or cancelled.
  | "SALES_DAILY_EMAIL"
  | "SALES_MEETING_CHANGED"
  // To every Super Admin: today's report at 22:10, and last month's on the
  // 1st at 08:00. One per person per day or month, keyed by `entityId`.
  | "ATTENDANCE_REPORT_DAILY"
  | "ATTENDANCE_REPORT_MONTHLY"
  // Every Thursday evening, to every Super Admin and Sales Admin: what each
  // person did on their deals that week. Keyed by the week's Sunday.
  | "SALES_WEEKLY_FUNNEL"
  // An important announcement, once, to everybody it is for.
  | "ANNOUNCEMENT"

export interface MailAttachment {
  filename: string
  content: Buffer
  /** Set for an image the html shows inline, as `cid:<this value>`. */
  cid?: string
  contentType?: string
  contentDisposition?: "inline" | "attachment"
}

let logoBytes: Buffer | null | undefined

/**
 * The logo, read once. Same two candidate paths as `brandAsset` in
 * `pdf.ts`: `src/templates` is copied beside `dist` by the build, so both
 * layouts find it. A missing file gives `null`, not a throw: the email still
 * goes out and shows the company name where the logo would be.
 */
async function readLogo(): Promise<Buffer | null> {
  if (logoBytes !== undefined) return logoBytes
  const candidates = [
    path.join(__dirname, "../templates/brand/logo.png"),
    path.join(process.cwd(), "src/templates/brand/logo.png"),
  ]
  for (const candidate of candidates) {
    try {
      logoBytes = await readFile(candidate)
      return logoBytes
    } catch {
      // try the next candidate
    }
  }
  console.error("[email] brand/logo.png not found; emails will show the company name instead")
  logoBytes = null
  return null
}

/**
 * Gmail strips `data:` images, so the logo travels as an inline attachment
 * that the html names by content id. Added here, in the one place mail leaves,
 * so no caller has to remember it.
 */
async function withLogo(d: Dispatch): Promise<MailAttachment[] | undefined> {
  if (!d.html.includes(`cid:${LOGO_CID}`)) return d.attachments
  const content = await readLogo()
  if (!content) return d.attachments
  return [
    ...(d.attachments ?? []),
    {
      filename: "logo.png",
      content,
      cid: LOGO_CID,
      contentType: "image/png",
      contentDisposition: "inline",
    },
  ]
}

export interface Dispatch {
  to: string
  kind: DispatchKind
  subject: string
  text: string
  html: string
  /** What the email is about, for the log. Same pair as AuditLog. */
  entity?: string
  entityId?: string
  attachments?: MailAttachment[]
}

/**
 * Built once and reused. Creating a transport per send meant a payroll run of
 * 500 payslips opened 500 TCP connections and 500 SMTP handshakes, which is
 * both slow and what providers rate-limit on.
 */
let transporter: Transporter | null = null

function getTransporter(): Transporter {
  if (!transporter) {
    // 465 is implicit TLS: the socket is encrypted before the SMTP
    // conversation begins, and nodemailer has to be told — left at the
    // default it opens in the clear, the server never replies, and the send
    // hangs until it times out. Every other port (587, 25) starts in the
    // clear and upgrades via STARTTLS, which `requireTLS` makes mandatory
    // rather than best-effort: without it a relay that fails to offer
    // STARTTLS gets the password in plaintext instead of an error.
    //
    // Brevo and Gmail are both 587. 465 is common enough elsewhere that
    // getting it wrong would look like "email silently does not work".
    const secure = env.SMTP_PORT === 465
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure,
      requireTLS: !secure,
      pool: true,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  }
  return transporter
}

/**
 * Whether mail actually leaves this process, said at boot.
 *
 * Without this the two modes are indistinguishable from outside: a server
 * with no SMTP_HOST accepts every send, writes a dispatch row and stamps it
 * `sentAt`, so the log reads identically to one that is really sending. The
 * only way to tell used to be to search the console for the fallback line.
 */
export function mailMode(): string {
  if (!env.SMTP_HOST) {
    return "email: console fallback (no SMTP_HOST) — nothing is actually sent"
  }
  const port = env.SMTP_PORT ?? 587
  const from = env.EMAIL_FROM ?? "(EMAIL_FROM not set)"
  return `email: sending via ${env.SMTP_HOST}:${port} as ${from}`
}

/**
 * The address mail goes out as.
 *
 * env.ts refuses to boot with SMTP_HOST set and EMAIL_FROM missing, so this
 * throws only if something bypassed that. It does not invent a sender: a
 * hardcoded fallback domain is one nobody owns, so it fails SPF, lands in
 * spam, and reads as broken code rather than as missing config.
 */
function fromAddress(): string {
  if (!env.EMAIL_FROM) {
    throw new Error("EMAIL_FROM is not set, so there is no address to send from")
  }
  return env.EMAIL_FROM
}

/**
 * Send, and throw if it fails.
 *
 * For the two emails a person is actively waiting on — a password reset link
 * and an email-change code. Swallowing those leaves someone staring at a
 * screen forever. Everything else should use `notify`.
 */
export async function sendMail(d: Dispatch): Promise<void> {
  const row = await prisma.emailDispatch.create({
    data: {
      to: d.to,
      kind: d.kind,
      subject: d.subject,
      entity: d.entity ?? null,
      entityId: d.entityId ?? null,
    },
  })

  try {
    if (!env.SMTP_HOST) {
      const note = d.attachments?.length ? ` (+${d.attachments.length} attachment)` : ""
      console.log(`[dev email fallback] To: ${d.to} | Subject: ${d.subject}${note}\n${d.text}`)
    } else {
      await getTransporter().sendMail({
        from: fromAddress(),
        to: d.to,
        subject: d.subject,
        text: d.text,
        html: d.html,
        attachments: await withLogo(d),
      })
    }
    await prisma.emailDispatch.update({ where: { id: row.id }, data: { sentAt: new Date() } })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await prisma.emailDispatch.update({ where: { id: row.id }, data: { error: message } })
    throw err
  }
}

/**
 * Send, and swallow a failure into the log.
 *
 * For every notification: an approved leave request must not roll back
 * because SMTP is down. The failure is not silent — it leaves a dispatch row
 * with `error` set, which is the point of the log.
 */
export async function notify(d: Dispatch): Promise<void> {
  await sendMail(d).catch((err) => {
    console.error(`[email] ${d.kind} to ${d.to} failed`, err)
  })
}
