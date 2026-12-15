// Brand-styled transactional email templates. Email clients require
// table-based layout and inline styles — Tailwind does not apply here.
//
// Dark-mode strategy: DO NOT fight the client. The email sets NO background
// colour, so it inherits the reader's own canvas (white in light mode, dark in
// dark mode). Text defaults to BLACK inline (correct on the light canvas), and
// a `@media (prefers-color-scheme: dark)` block flips the `.t` / `.t-muted`
// classes to WHITE for clients that honour it (Apple Mail, iOS, Outlook app);
// Gmail — which ignores the query and auto-inverts — turns the same black text
// white on its dark canvas. Either path lands on white-on-dark. Yellow accents
// (#E1D03F) are left unclassed so they stay yellow in BOTH modes. Result:
// black + yellow on light, white + yellow on dark, immune to inversion.
//
// That now applies to the Slay mail alone. Both Stride mails — welcome and
// ticket — use a second, light-only system: the paper sheet, documented further
// down, which paints its own background instead of inheriting the reader's.
// Read that block before touching either.

type EmailContent = { subject: string; htmlContent: string }

const YELLOW = '#E1D03F' // accent — identical in light and dark
const BLACK = '#010101' // primary text (light mode) + text on the yellow CTA

// Light-mode text/border values (dark-mode equivalents live in DARK_OVERRIDES).
const TEXT = '#010101' // primary copy  → #ffffff in dark (.t)
const MUTED = '#5A5560' // secondary copy → #CFC9D6 in dark (.t-muted)
const DIM = '#8A8590' // faint separators (also .t-muted)
const BORDER = '#E4E1E8' // card borders → #3A3A3A in dark (.card)

// The dark-mode rule set, wrapped in markers so the artifact-preview build can
// extract it and force either mode. Do not remove the /*RULES-*/ markers.
// `.slay-a` is Slay's accent copy: deep pink on the light canvas, lime on the
// dark one. Harmless to the Stride templates, which never carry the class.
const DARK_OVERRIDES =
  '/*RULES-START*/.t{color:#ffffff !important;}.t-muted{color:#CFC9D6 !important;}.card{border-color:#3A3A3A !important;}.slay-a{color:#B6F33B !important;}/*RULES-END*/'

// ── Slay Run Club ────────────────────────────────────────────────────────────
// A second brand sharing this file (and Brevo's authenticated sender domain).
// Its palette is pink + lime, and the same canvas-agnostic rules apply: the
// email sets no background, so both colours have to survive a white canvas AND
// a dark one.
//
// Both values are sampled from the logo artwork, not eyeballed.
//
// SLAY_PINK is the identity pink, used only as a FILL — at 3.98:1 on white it
// is under AA for copy. SLAY_PINK_INK is the same hue darkened to 5.9:1 for
// accent copy on a light canvas, and the `.slay-a` class swaps it for lime in
// dark mode, where lime reads at 13.5:1 and the pink does not. Buttons are
// lime-on-black at 15.9:1 — the logo's own pairing, inverted.
const SLAY_PINK = '#E6358F'
const SLAY_PINK_INK = '#BE1470' // accent copy, light canvas
const SLAY_LIME = '#B6F33B'

const BODY_FONT = "'Figtree', 'Helvetica Neue', Helvetica, Arial, sans-serif"
const HEADING_FONT = "'Libre Baskerville', Georgia, 'Times New Roman', serif"
const MONO_FONT = "'Geist Mono', 'Courier New', Courier, monospace"

// Complete HTML document with NO background colour — the reader's own light/dark
// canvas shows through, and the .t/.t-muted classes adapt the copy to it.
function emailDocument(body: string): string {
  return `<!DOCTYPE html>
<html lang="en" style="margin:0;padding:0;">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <meta name="supported-color-schemes" content="light dark">
    <style>
      :root { color-scheme: light dark; supported-color-schemes: light dark; }
      html, body { margin:0; padding:0; }
      /*DARK-START*/@media (prefers-color-scheme: dark) {${DARK_OVERRIDES}}/*DARK-END*/
      @import url('https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Figtree:wght@400;500;600;700&family=Geist+Mono:wght@400;700&display=swap');
    </style>
  </head>
  <body style="margin:0;padding:0;">
    ${body}
  </body>
</html>`
}

// Purple-and-yellow wordmark on white, cropped tight, for the masthead of every
// paper-sheet mail. PNG, not WebP, for Outlook.
const WORDMARK_URL =
  'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets/email-icons/stride-logo-wordmark.png'
const DUCKY_URL =
  'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets/ducky-2.png'
const ICON_BASE =
  'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets/email-icons'
// Square pink logo tile, PNG because Gmail strips inline SVG. Uploaded by
// scripts/upload-slay-logo.mjs.
const SLAY_LOGO_URL =
  'https://ienotcjldormdxrzukpk.supabase.co/storage/v1/object/public/stride-assets/images/web-assets/email-icons/slay-run-club-logo.png'

const HOME_URL = 'https://www.strideclub.in'
const INSTAGRAM_URL = 'https://www.instagram.com/stride_runclub_bengaluru/'
const STRAVA_URL = 'https://strava.app.link/eFnB8k3rw2b'

const FOOTER_LINKS = [
  { title: 'Blog', href: `${HOME_URL}/blog` },
  { title: 'Partnerships', href: `${HOME_URL}/partnerships` },
  { title: 'Privacy Policy', href: `${HOME_URL}/privacy-policy` },
  { title: 'Terms of Service', href: `${HOME_URL}/terms-of-service` },
  { title: 'Contact Us', href: `${HOME_URL}/contact-us` },
]

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function firstName(fullName: string | null): string {
  const first = fullName?.trim().split(/\s+/)[0]
  return first ? escapeHtml(first) : 'runner'
}

// Deliberately local rather than imported from @/lib/utils/money. This module has
// NO imports on purpose: scripts/build-email-artifact.mjs runs it through
// ts.transpileModule and imports the output directly, with no bundler and no path
// alias resolution, so a single value import would break the preview build.
function formatRupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN')}`
}
function priceLabel(paise: number): string {
  return paise === 0 ? 'Free' : formatRupees(paise)
}

/** Structural, for the same no-imports reason. Mirrors SelectedPackage. */
type EmailPackage = { id: string; name: string; amountPaise: number }

/**
 * Which ticket email this is.
 *
 * `confirmed` — the ordinary "you registered, here's your ticket" mail.
 * `selected`  — an invite-only application that an admin just approved. Same
 *               ticket, different framing: the news is the selection, not the
 *               booking, because the runner has been waiting on a decision.
 *
 * One builder rather than two templates: the ticket card, Stride Tag block and
 * calendar button must never drift between them.
 */
type TicketVariant = 'confirmed' | 'selected'

type TicketEmailParams = {
  fullName: string | null
  eventName: string
  /** Picks the event's own invite-only note, if it has one. */
  eventSlug: string
  eventDate: string | null
  location: string | null
  locationUrl: string | null
  /** The event's run route, when one is set. Strava, Komoot or anything else. */
  routeUrl: string | null
  bannerUrl: string | null
  runnerTag: string | null
  calendarUrl: string | null
  confirmationUrl: string
  amountPaidPaise: number | null
  paymentId: string | null
  selectedPackages?: EmailPackage[]
  /**
   * The Stride WhatsApp community invite link, from STRIDE_COMMUNITY_WHATSAPP_URL.
   * Only the selection mail's standard note uses it; without it that line is dropped.
   */
  whatsappUrl?: string | null
}


// ─────────────────────────────────────────────────────────────────────────────
// Paper system — the MAP Fitness Festival sheet
// ─────────────────────────────────────────────────────────────────────────────
// The festival mail (scripts/map-festival-email.mjs, itself extracted from the
// approved preview artifact) reads like a printed card: a warm ground, a white
// 600px sheet, a high-contrast serif at a large size, and a single yellow rule
// as the only brand accent. The ticket email now uses that same sheet.
//
// It is deliberately LIGHT ONLY, unlike the canvas-agnostic strategy documented
// at the top of this file: the sheet paints its own background, so there is no
// reader canvas to inherit and nothing for a `prefers-color-scheme` rule to
// flip. `color-scheme: light only` is the ask to clients that honour it not to
// invert. The welcome email keeps the older no-background approach — the two
// systems co-exist on purpose, and neither should be "unified" without a
// redesign of both.
//
// Yellow is a FILL here, never a text colour: #E1D03F on white is 1.6:1, well
// under AA. Where the tag needs to shout, the fill is yellow and the text is
// ink (~11:1).

const PAPER_GROUND = '#EDEAE4' // the canvas around the sheet
const PAPER_SHEET = '#FFFFFF'
const PAPER_INK = '#1C1A22' // headings and emphasis
const PAPER_BODY = '#4A4652' // running copy
const PAPER_MUTED = '#79737F' // labels, captions, footer
const PAPER_STONE = '#F4F1ED' // the step-card fill
const PAPER_RULE = '#E4E0DA' // hairlines
const PURPLE = '#4B2862' // primary CTA fill + inline links

const DISPLAY_FONT = "'Instrument Serif', Georgia, 'Times New Roman', serif"
const PAPER_FONT = "'Instrument Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif"

// Instrument Serif ships one weight; the display size does the work instead.
const DISPLAY_WEIGHT = '400'

// A <link> rather than the @import the older document uses: the preview harness
// strips @import to load fonts itself, and this sheet needs faces that harness
// does not carry.
const PAPER_FONT_LINK =
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Instrument+Sans:wght@400;500;600;700&family=Geist+Mono:wght@400;700&display=swap">'

const PAPER_PAD = 'padding-left:36px;padding-right:36px;'

/** Full sheet document: warm ground (or a brand's own tint), centred white card, mobile rules. */
function paperDocument(params: { title: string; preheader: string; sheet: string; ground?: string }): string {
  const ground = params.ground ?? PAPER_GROUND
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light only">
    <meta name="supported-color-schemes" content="light only">
    <title>${params.title}</title>
    ${PAPER_FONT_LINK}
    <style>
      body { margin:0; padding:0; width:100% !important; background:${ground}; -webkit-text-size-adjust:100%; }
      img { border:0; outline:none; text-decoration:none; -ms-interpolation-mode:bicubic; }
      table { border-collapse:collapse; }
      a { text-decoration:none; }
      .col { width:600px; }
      .pad { padding-left:36px; padding-right:36px; }
      @media only screen and (max-width:620px) {
        .col { width:100% !important; }
        .pad { padding-left:22px !important; padding-right:22px !important; }
        .h1 { font-size:27px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:${ground};">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${params.preheader}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${ground};">
      <tr>
        <td align="center" style="padding:28px 12px 40px;">
          <table role="presentation" class="col" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background:${PAPER_SHEET};border-radius:16px;overflow:hidden;">
            ${params.sheet}
            <tr><td style="height:34px;font-size:0;line-height:0;">&nbsp;</td></tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

/** Logo, centred, with the yellow rule beneath it. */
function paperMasthead(): string {
  return `
            <tr>
              <td class="pad" align="center" style="${PAPER_PAD}padding-top:34px;padding-bottom:26px;text-align:center;">
                <a href="${HOME_URL}" target="_blank" style="text-decoration:none;">
                  <img src="${WORDMARK_URL}" alt="Stride Run Club" width="200" style="display:inline-block;width:200px;max-width:60%;height:auto;border:0;">
                </a>
                <div style="width:46px;height:4px;background:${YELLOW};border-radius:2px;margin:18px auto 0;"></div>
              </td>
            </tr>`
}


/** Primary CTA — purple fill, white text, rounded-md. Never a pill. */
function paperCta(href: string, label: string): string {
  return `
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td align="center" bgcolor="${PURPLE}" style="background:${PURPLE};border-radius:6px;">
                      <a href="${href}" target="_blank" style="display:block;padding:16px 24px;font-family:${PAPER_FONT};font-size:16px;font-weight:700;letter-spacing:.01em;color:#FFFFFF;text-decoration:none;">${label}</a>
                    </td>
                  </tr>
                </table>`
}

/** Secondary CTA — outline only, so it never competes with the purple one. */
function paperGhostCta(href: string, label: string, iconHtml = ''): string {
  return `
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 0;border:1px solid ${PAPER_RULE};border-radius:6px;">
                  <tr>
                    <td align="center" style="text-align:center;">
                      <a href="${href}" target="_blank" style="display:block;padding:14px 24px;font-family:${PAPER_FONT};font-size:15px;font-weight:600;color:${PAPER_INK};text-decoration:none;">${iconHtml}${label}</a>
                    </td>
                  </tr>
                </table>`
}

/**
 * The welcome email's footer, recoloured for white paper. "Move as One." is set
 * in brand yellow there, which survives that template's transparent canvas but
 * not this white sheet, so it is set in ink. Links and order are identical.
 */
function paperFooter(): string {
  const links = FOOTER_LINKS.map(
    l =>
      `<a href="${l.href}" target="_blank" style="font-family:${PAPER_FONT};font-size:12px;color:${PAPER_MUTED};text-decoration:none;">${l.title}</a>`
  ).join(`<span style="color:${PAPER_RULE};">&nbsp;&nbsp;·&nbsp;&nbsp;</span>`)

  return `
            <tr>
              <td class="pad" style="${PAPER_PAD}">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${PAPER_RULE};">
                  <tr>
                    <td align="center" style="padding:26px 0 0;text-align:center;">
                      <img src="${DUCKY_URL}" alt="Ducky, the Stride mascot" width="72" style="display:inline-block;width:72px;height:auto;border:0;">
                    </td>
                  </tr>
                  <tr>
                    <td align="center" style="padding:14px 0 0;text-align:center;font-family:${PAPER_FONT};font-size:13px;line-height:1.6;color:${PAPER_MUTED};">
                      Bengaluru&#39;s running community for every pace.<br>Events, group runs, and training.
                    </td>
                  </tr>
                  <tr>
                    <td align="center" style="padding:16px 0 0;text-align:center;font-family:${PAPER_FONT};font-size:12px;line-height:1.9;">${links}</td>
                  </tr>
                  <tr>
                    <td align="center" style="padding:16px 0 0;text-align:center;">
                      <a href="${INSTAGRAM_URL}" target="_blank" style="display:inline-block;padding:0 9px;text-decoration:none;">
                        <img src="${ICON_BASE}/instagram.png" alt="Instagram" width="22" height="22" style="display:inline-block;width:22px;height:22px;border:0;">
                      </a>
                      <a href="${STRAVA_URL}" target="_blank" style="display:inline-block;padding:0 9px;text-decoration:none;">
                        <img src="${ICON_BASE}/strava.png" alt="Strava" width="22" height="22" style="display:inline-block;width:22px;height:22px;border:0;">
                      </a>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:24px 0 0;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${PAPER_RULE};">
                        <tr>
                          <td style="padding:18px 0 0;font-family:${PAPER_FONT};font-size:11px;line-height:1.5;color:${PAPER_MUTED};">&copy; ${new Date().getFullYear()} Stride Run Club, Bengaluru</td>
                          <td align="right" style="padding:18px 0 0;text-align:right;font-family:${DISPLAY_FONT};font-weight:${DISPLAY_WEIGHT};font-size:19px;line-height:1.4;letter-spacing:-0.005em;color:${PAPER_INK};">Move as One.</td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`
}

// The details list puts the day on the value line and the time on the quieter
// line under it. Two formatters rather than one combined string, sliced:
// the locale decides where the separator falls, so a slice would be fragile.
function formatEventDayIST(eventDate: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(eventDate))
}
function formatEventTimeIST(eventDate: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(eventDate))
}

/**
 * One row of the ticket's details list: a fixed label column, the value beside
 * it, hairlines between rows. Rows stack one after another at every width, so
 * nothing has to reflow on mobile. The label column stays narrow enough to
 * leave the value ~230px on a 375px screen.
 */
function paperDetailRow(label: string, valueHtml: string, first = false): string {
  const rule = first ? '' : `border-top:1px solid ${PAPER_RULE};`
  return `
                  <tr>
                    <td valign="top" width="84" style="width:84px;${rule}padding:17px 12px 15px 0;font-family:${PAPER_FONT};font-size:10px;font-weight:700;letter-spacing:.15em;text-transform:uppercase;line-height:20px;color:${PAPER_MUTED};">${label}</td>
                    <td valign="top" style="${rule}padding:14px 0;font-family:${PAPER_FONT};font-size:15.5px;line-height:1.55;font-weight:600;color:${PAPER_INK};">${valueHtml}</td>
                  </tr>`
}

/** The quieter second line under a details value: a time, a link, an id. */
function paperDetailSub(html: string): string {
  return `<div style="font-family:${PAPER_FONT};font-size:13.5px;line-height:1.5;font-weight:400;color:${PAPER_BODY};padding-top:2px;">${html}</div>`
}

/**
 * A "here is what to do next" block: icon, title, one paragraph.
 *
 * The icons are yellow glyphs on transparent, which all but vanish on the stone
 * panel (1.7:1). They sit on a purple tile instead — the brand's own pairing at
 * 5.5:1, and the same purple as the button above them. Outlook renders the tile
 * square because it drops border-radius; that is fine.
 */
function paperStepCard(icon: string, title: string, bodyHtml: string): string {
  return `
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:14px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAPER_STONE};border-radius:12px;">
                  <tr>
                    <td style="padding:20px 22px;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td valign="middle" width="44" bgcolor="${PURPLE}" style="width:44px;height:44px;background:${PURPLE};border-radius:8px;text-align:center;">
                            <img src="${ICON_BASE}/${icon}.png" alt="" width="24" style="display:inline-block;width:24px;height:24px;border:0;vertical-align:middle;">
                          </td>
                          <td width="12" style="width:12px;font-size:0;line-height:0;">&nbsp;</td>
                          <td valign="middle">
                            <div style="font-family:${PAPER_FONT};font-size:16px;font-weight:650;line-height:1.3;color:${PAPER_INK};">${title}</div>
                          </td>
                        </tr>
                      </table>
                      <p style="margin:12px 0 0;font-family:${PAPER_FONT};font-size:14.5px;line-height:1.62;color:${PAPER_BODY};">${bodyHtml}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`
}

/** Inline link inside sheet copy. Purple, never yellow — see the palette note. */
function paperLink(href: string, label: string): string {
  return `<a href="${href}" target="_blank" style="color:${PURPLE};font-weight:650;text-decoration:underline;">${label}</a>`
}

/**
 * Run-day notes for individual invite-only events, keyed by event slug. They
 * go out only in the "You're selected" mail for that event; every other ticket
 * email carries no note. Copy is HTML, so any `'` is written as `&#39;`.
 *
 * `subject` and `intro` replace the standard subject line and opening
 * paragraphs. `directionsLabel` adds a "get directions" button beside the
 * ticket button, pointing at the event's own map link.
 */
type InviteNote = {
  title: string
  items: string[]
  subject?: string
  intro?: string[]
  directionsLabel?: string
  /** Replaces the event's map link in this mail, e.g. a pin on one store inside a mall. */
  locationUrl?: string
}

const FOOT_LOCKER_INSTAGRAM_URL = 'https://www.instagram.com/footlockerindia_official/'

const INVITE_NOTES: Record<string, InviteNote> = {
  'the-foot-locker-run': {
    subject: "You're selected for the Foot Locker Run",
    intro: [
      'Congratulations, you&#39;ve secured a spot at the Run with Foot Locker.',
      'We start at the Foot Locker store at Phoenix Marketcity, Whitefield, on Saturday, 28 November. Get more details below.',
    ],
    directionsLabel: 'Get directions to the venue',
    locationUrl: 'https://maps.app.goo.gl/QdoaikkG6awZMpiX9',
    title: 'More about the run',
    items: [
      'Arrive at <b>6 a.m.</b> at the Foot Locker store, Lower Ground Floor, Phoenix Marketcity, Whitefield.',
      'Tees are available on a first-come, first-served basis. The sizes are subject to availability. Tees are non-returnable.',
      'Entry closes at <b>6:30 a.m.</b> at the Foot Locker store. No meal coupons or tees will be available after that. So, arrive on time.',
      'Parking at Phoenix Marketcity is available on a paid basis.',
      'There is no bag drop-off at the venue. Carry light.',
      'You may use the mall restrooms to change into the Foot Locker tee.',
      `Tag ${paperLink(INSTAGRAM_URL, 'stride_runclub_bengaluru')} and ${paperLink(FOOT_LOCKER_INSTAGRAM_URL, 'footlockerindia_official')} in all your shares.`,
      'Come in sports gear with comfortable shoes.',
      'This is not a race. Walk or run at your own pace.',
      'One loop of the route is less than 1 km. Runners will be required to complete multiple rounds to complete the required distance.',
      'Foot Locker goodies are for contest winners, subject to availability.',
      `For further updates, follow ${paperLink(INSTAGRAM_URL, 'stride_runclub_bengaluru')} on Instagram.`,
    ],
  },
  'the-buddy-run': {
    title: 'A quick vibe check',
    items: [
      'By participating, you confirm that you&#39;re medically fit.',
      'Participant check-in closes at 6:40 am.',
      'Wear comfortable sports gear.',
      'Parking is available on public roads and is at the participant&#39;s discretion. Organisers are not responsible for vehicle security.',
      `Share your stories by tagging ${paperLink(INSTAGRAM_URL, 'stride_runclub_bengaluru')}. We will reshare all your memories.`,
    ],
  },
}

/**
 * The one line every selection mail carries unless the event has its own note
 * above. Nothing here is about one event, so a new invite-only run needs no code.
 */
function standardInviteLine(whatsappUrl: string | null | undefined): string {
  const instagram = paperLink(INSTAGRAM_URL, 'Instagram handle')
  return whatsappUrl
    ? `Join our ${paperLink(escapeHtml(whatsappUrl), 'WhatsApp community')} or follow our ${instagram} to get updates about the run.`
    : `Follow our ${instagram} to get updates about the run.`
}

function paperInviteNote(eventSlug: string, whatsappUrl: string | null | undefined): string {
  const note = INVITE_NOTES[eventSlug]
  const title = note?.title ?? 'Stay Updated'
  const body = note
    ? `<ul style="margin:10px 0 0;padding:0 0 0 20px;font-family:${PAPER_FONT};font-size:15px;line-height:1.6;color:${PAPER_BODY};">${note.items
        .map(item => `<li style="margin:0 0 8px;padding:0;">${item}</li>`)
        .join('')}</ul>`
    : `<p style="margin:8px 0 0;font-family:${PAPER_FONT};font-size:15px;line-height:1.6;color:${PAPER_BODY};">${standardInviteLine(whatsappUrl)}</p>`

  return `
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:28px;">
                <p style="margin:0;font-family:${PAPER_FONT};font-size:16px;line-height:1.6;font-weight:650;color:${PAPER_INK};">${title}</p>
                ${body}
              </td>
            </tr>`
}

export function welcomeEmail(params: {
  fullName: string | null
  username: string
  siteUrl: string
}): EmailContent {
  const { fullName, username, siteUrl } = params
  const profileUrl = `${siteUrl}/profile/${encodeURIComponent(username)}`
  const eventsUrl = `${siteUrl}/events`
  const milestonesUrl = `${siteUrl}/milestones`

  const sheet = `${paperMasthead()}
            <tr>
              <td class="pad" align="center" style="${PAPER_PAD}padding-bottom:20px;text-align:center;">
                <h1 class="h1" style="margin:0;font-family:${DISPLAY_FONT};font-weight:${DISPLAY_WEIGHT};font-size:35px;line-height:1.14;letter-spacing:-0.005em;color:${PAPER_INK};text-align:center;">Welcome to the club</h1>
                <p style="margin:10px 0 0;font-family:${PAPER_FONT};font-size:17px;line-height:1.5;color:${PAPER_BODY};text-align:center;">You&#39;re officially a Stride Run Club member.</p>
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:24px;">
                <p style="margin:0 0 14px;font-family:${PAPER_FONT};font-size:16px;line-height:1.65;color:${PAPER_INK};font-weight:600;">Hey ${firstName(fullName)},</p>
                <p style="margin:0 0 14px;font-family:${PAPER_FONT};font-size:16px;line-height:1.68;color:${PAPER_BODY};">Welcome to India&#39;s fastest-growing fitness community.</p>
                <p style="margin:0;font-family:${PAPER_FONT};font-size:16px;line-height:1.68;color:${PAPER_BODY};">Whether you&#39;re chasing your first 5K or your next marathon, you&#39;ll train alongside a community that makes fitness more fun and keeps you going.</p>
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:32px;">
                ${paperCta(profileUrl, 'View your profile')}
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:14px;">
                <div style="font-family:${PAPER_FONT};font-size:11px;font-weight:700;letter-spacing:.15em;text-transform:uppercase;color:${PAPER_MUTED};">Your next steps</div>
              </td>
            </tr>
            ${paperStepCard(
              'footprints',
              'Join your first experience',
              `No matter your fitness level, you&#39;ll always find a run that&#39;s right for you. We organize 2&#8211;3 community runs every week. ${paperLink(eventsUrl, 'Join the next experience here')}.`
            )}
            ${paperStepCard(
              'circle-user-round',
              'Your runner profile',
              'Add a photo, link your Strava, and tell your story so the crew can find you. Your Stride Tag is your check-in pass at every run.'
            )}
            ${paperStepCard(
              'circle-check-big',
              'Show up, earn rewards',
              `You don&#39;t have to be the fastest runner to earn recognition. Just keep showing up. Attend more runs, climb through our membership tiers, and unlock rewards reserved for our most committed members. ${paperLink(milestonesUrl, 'View the milestones here')}.`
            )}
            <tr><td style="height:18px;font-size:0;line-height:0;">&nbsp;</td></tr>
            ${paperFooter()}`

  return {
    subject: "Welcome to Stride Run Club - The 'Fittest Club' in India.",
    htmlContent: paperDocument({
      title: 'Welcome to Stride Run Club',
      preheader: 'You&#39;re officially a Stride Run Club member. Here is how to get started.',
      sheet,
    }),
  }
}

const STRIDE_WHATSAPP_URL = 'https://chat.whatsapp.com/FQV2XHcUW6pFmxpogkfcMP'

/**
 * Sent in bulk to Foot Locker Run applicants who were not selected. Not wired to
 * an admin action: it goes out once, from a script, after approvals close.
 */
export function footLockerApplicationUpdateEmail(params: { fullName: string | null }): EmailContent {
  const paragraph = (html: string, last = false) =>
    `<p style="margin:0 0 ${last ? 0 : 14}px;font-family:${PAPER_FONT};font-size:16px;line-height:1.68;color:${PAPER_BODY};">${html}</p>`

  const sheet = `${paperMasthead()}
            <tr>
              <td class="pad" align="center" style="${PAPER_PAD}padding-bottom:20px;text-align:center;">
                <h1 class="h1" style="margin:0;font-family:${DISPLAY_FONT};font-weight:${DISPLAY_WEIGHT};font-size:35px;line-height:1.14;letter-spacing:-0.005em;color:${PAPER_INK};text-align:center;">See you next time</h1>
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:24px;">
                <p style="margin:0 0 14px;font-family:${PAPER_FONT};font-size:16px;line-height:1.65;color:${PAPER_INK};font-weight:600;">Hey ${firstName(params.fullName)},</p>
                ${paragraph('Thanks for applying for Run with Foot Locker by Stride Run Club!')}
                ${paragraph('Unfortunately, we couldn&#39;t proceed with your application this time. But we&#39;d love to have you join us for one of our upcoming runs.')}
                ${paragraph('There are no spot registrations. We have limited spots for this experience and couldn&#39;t accommodate everyone.')}
                ${paragraph(`We host community runs twice every week. Stay tuned to our Instagram, ${paperLink(INSTAGRAM_URL, '@stride_runclub_bengaluru')}, and join our ${paperLink(STRIDE_WHATSAPP_URL, 'WhatsApp community')} to stay updated on upcoming runs and experiences.`)}
                ${paragraph('Thanks,<br>Sidharth, founder,<br>Stride Run Club', true)}
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:32px;">
                ${paperCta(STRIDE_WHATSAPP_URL, 'Join the WhatsApp community')}
                ${paperGhostCta(INSTAGRAM_URL, 'Follow us on Instagram')}
              </td>
            </tr>
            ${paperFooter()}`

  const subject = 'Update on Your Run with Foot Locker Application'
  return {
    subject,
    htmlContent: paperDocument({
      title: escapeHtml(subject),
      preheader: 'Thanks for applying for Run with Foot Locker by Stride Run Club.',
      sheet,
    }),
  }
}

export type ApplicationNotSelectedEmailParams = {
  fullName: string | null
  /** The event's name, straight from the event row. */
  eventName: string
  /** The Stride WhatsApp community invite link, from STRIDE_COMMUNITY_WHATSAPP_URL. */
  whatsappUrl: string
}

/**
 * An invite-only application was rejected. Sent by the admin Reject action for
 * any event: the only event fact in it is the name, so no event needs its own
 * copy. No em dashes in runner copy.
 */
export function applicationNotSelectedEmail(params: ApplicationNotSelectedEmailParams): EmailContent {
  const eventName = escapeHtml(params.eventName)
  const whatsappUrl = escapeHtml(params.whatsappUrl)
  const paragraph = (html: string, last = false) =>
    `<p style="margin:0 0 ${last ? 0 : 14}px;font-family:${PAPER_FONT};font-size:16px;line-height:1.68;color:${PAPER_BODY};">${html}</p>`

  const sheet = `${paperMasthead()}
            <tr>
              <td class="pad" align="center" style="${PAPER_PAD}padding-bottom:20px;text-align:center;">
                <h1 class="h1" style="margin:0;font-family:${DISPLAY_FONT};font-weight:${DISPLAY_WEIGHT};font-size:35px;line-height:1.14;letter-spacing:-0.005em;color:${PAPER_INK};text-align:center;">See you next time</h1>
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:24px;">
                <p style="margin:0 0 14px;font-family:${PAPER_FONT};font-size:16px;line-height:1.65;color:${PAPER_INK};font-weight:600;">Hey ${firstName(params.fullName)},</p>
                ${paragraph(`Thanks for applying for ${eventName} with Stride Run Club!`)}
                ${paragraph('Unfortunately, we couldn&#39;t offer you a spot this time. Spots for this run were limited and we couldn&#39;t accommodate everyone who applied.')}
                ${paragraph('There are no spot registrations, so please don&#39;t travel to the venue without a confirmed invite.')}
                ${paragraph(`We&#39;d love to have you at one of our upcoming runs. We host community runs every week. Follow us on Instagram, ${paperLink(INSTAGRAM_URL, '@stride_runclub_bengaluru')}, and join our ${paperLink(whatsappUrl, 'WhatsApp community')} to hear about the next one.`)}
                ${paragraph('Thanks,<br>Sidharth, founder,<br>Stride Run Club', true)}
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:32px;">
                ${paperCta(whatsappUrl, 'Join the WhatsApp community')}
                ${paperGhostCta(INSTAGRAM_URL, 'Follow us on Instagram')}
              </td>
            </tr>
            ${paperFooter()}`

  const subject = `Update on your ${params.eventName} application`
  return {
    subject,
    htmlContent: paperDocument({
      title: escapeHtml(subject),
      preheader: `Thanks for applying for ${eventName} with Stride Run Club.`,
      sheet,
    }),
  }
}

export type CommunityInviteApprovedEmailParams = {
  fullName: string | null
  /** The Stride WhatsApp community invite link. Private: only approved applicants get it. */
  whatsappUrl: string
}

// ── The community invite letter ─────────────────────────────────────────────
// A purple hero with the invite, then a short letter from the founder.
// Gmail and Outlook ignore web fonts, so every stack leads with what those
// clients render: Georgia for the serif (Libre Baskerville, the site's heading
// face, loads only in Apple Mail and falls back to a near-identical Georgia),
// Helvetica/Arial for the body. Outlook on Windows ignores font stacks
// entirely; the mso block re-states them.
const LETTER_GROUND = '#F3F1EC'
const LETTER_INK = '#16141A'
const LETTER_BODY = '#3B3740'
const LETTER_MUTED = '#8A8590'
const LETTER_RULE = '#E6E2DB'
const LETTER_TINT = '#F5F1F8' // pale purple panel behind the rules
const LETTER_SERIF = "'Libre Baskerville', Georgia, 'Times New Roman', serif"
const LETTER_SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif"
const LOGO_ON_DARK_URL = `${ICON_BASE}/stride-logo-on-dark.png` // yellow and white wordmark, 339x128

const COMMUNITY_RULES_HTML = [
  'Don&#39;t DM anyone from the community without their consent.',
  'Don&#39;t post external links, running-related or otherwise, without the admin&#39;s approval.',
  'Don&#39;t sell goods or services in the community.',
  'Don&#39;t post content unrelated to running or fitness.',
]

function letterDocument(params: { title: string; preheader: string; body: string }): string {
  return `<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <meta name="color-scheme" content="light only">
    <meta name="supported-color-schemes" content="light only">
    <title>${params.title}</title>
    <!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
    <style>td, p, a, li, div { font-family: Arial, sans-serif !important; } .serif, .serif a { font-family: Georgia, serif !important; }</style><![endif]-->
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&display=swap">
    <style>
      body { margin:0; padding:0; width:100% !important; background:${LETTER_GROUND}; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
      img { border:0; outline:none; text-decoration:none; -ms-interpolation-mode:bicubic; }
      table { border-collapse:collapse; mso-table-lspace:0; mso-table-rspace:0; }
      a { color:${PURPLE}; }
      .col { width:600px; }
      .pad { padding-left:56px; padding-right:56px; }
      @media only screen and (max-width:620px) {
        .col { width:100% !important; }
        .pad { padding-left:26px !important; padding-right:26px !important; }
        .h1 { font-size:31px !important; line-height:39px !important; }
        .btn { display:block !important; padding-left:16px !important; padding-right:16px !important; }
        .full { width:100% !important; height:auto !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:${LETTER_GROUND};">
    <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;">${params.preheader}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${LETTER_GROUND}" style="background:${LETTER_GROUND};">
      <tr>
        <td align="center" style="padding:32px 10px 48px;">
          <table role="presentation" class="col" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:600px;max-width:600px;background:#FFFFFF;border-radius:14px;overflow:hidden;">
            ${params.body}
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

/** Bulletproof yellow button: VML for Outlook on Windows, a padded link everywhere else. */
function letterButton(href: string, label: string): string {
  return `<!--[if mso]>
                <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${href}" style="height:54px;v-text-anchor:middle;width:320px;" arcsize="8%" stroke="f" fillcolor="${YELLOW}">
                  <center style="color:${BLACK};font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${label}</center>
                </v:roundrect>
                <![endif]--><!--[if !mso]><!-->
                <a href="${href}" target="_blank" class="btn" style="display:inline-block;background:${YELLOW};border-radius:6px;padding:18px 34px;font-family:${LETTER_SANS};font-size:16px;line-height:18px;font-weight:700;color:${BLACK};text-decoration:none;text-align:center;">${label}&nbsp;&nbsp;&rarr;</a>
                <!--<![endif]-->`
}

function letterRuleRow(index: number, html: string, last: boolean): string {
  return `
                        <tr>
                          <td valign="top" width="44" style="width:44px;padding:0 0 ${last ? 0 : 18}px;">
                            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                              <td width="30" height="30" align="center" valign="middle" bgcolor="${PURPLE}" class="serif" style="width:30px;height:30px;background:${PURPLE};border-radius:15px;font-family:${LETTER_SERIF};font-size:14px;line-height:30px;font-weight:700;color:${YELLOW};text-align:center;">${index}</td>
                            </tr></table>
                          </td>
                          <td valign="top" style="padding:4px 0 ${last ? 0 : 18}px;font-family:${LETTER_SANS};font-size:15px;line-height:23px;color:${LETTER_INK};">${html}</td>
                        </tr>`
}

/**
 * Sent once, when an admin approves a /join-whatsapp-community application in
 * the Stride Approvals tab. Its one job is the WhatsApp link: the button sits
 * in the hero, above the fold, with the raw link lower down for clients that
 * block buttons. The rules repeat the ones the applicant agreed to.
 * No em dashes in member copy.
 */
export function communityInviteApprovedEmail(params: CommunityInviteApprovedEmailParams): EmailContent {
  const { fullName, whatsappUrl } = params
  const paragraph = (html: string, last = false) =>
    `<p style="margin:0 0 18px;margin-bottom:${last ? 0 : 18}px;font-family:${LETTER_SANS};font-size:16px;line-height:27px;color:${LETTER_BODY};">${html}</p>`

  const body = `
            <tr>
              <td bgcolor="${PURPLE}" align="center" class="pad" style="background:${PURPLE};padding:44px 56px 46px;text-align:center;">
                <a href="${HOME_URL}" target="_blank"><img src="${LOGO_ON_DARK_URL}" alt="Stride Run Club" width="124" style="display:inline-block;width:124px;height:auto;border:0;"></a>
                <div style="height:40px;line-height:40px;font-size:0;">&nbsp;</div>
                <p style="margin:0 0 14px;font-family:${LETTER_SANS};font-size:14px;line-height:20px;font-weight:700;color:${YELLOW};">You&#39;re in</p>
                <h1 class="h1 serif" style="margin:0;font-family:${LETTER_SERIF};font-weight:400;font-size:38px;line-height:47px;letter-spacing:-0.01em;color:#FFFFFF;text-align:center;">Welcome to the Stride WhatsApp Community</h1>
                <div style="height:30px;line-height:30px;font-size:0;">&nbsp;</div>
                ${letterButton(whatsappUrl, 'Join the community')}
              </td>
            </tr>
            <tr>
              <td class="pad" style="padding:44px 56px 0;">
                ${paragraph(`Hi ${firstName(fullName)},`)}
                ${paragraph('Thank you for telling us what you want from your running. We read every application, and we are glad to have you with us.')}
                ${paragraph('Every run, experience and announcement is shared in our WhatsApp community first. Come say hi when you join, and we&#39;ll see you at your first run.', true)}
              </td>
            </tr>
            <tr>
              <td class="pad" style="padding:40px 56px 0;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${LETTER_TINT}" style="background:${LETTER_TINT};border-radius:12px;">
                  <tr>
                    <td style="padding:32px 28px 30px;">
                      <h2 class="serif" style="margin:0 0 24px;font-family:${LETTER_SERIF};font-weight:400;font-size:24px;line-height:32px;color:${LETTER_INK};text-align:center;">A few house rules</h2>
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${COMMUNITY_RULES_HTML.map((rule, i, all) => letterRuleRow(i + 1, rule, i === all.length - 1)).join('')}
                      </table>
                      <p style="margin:24px 0 0;padding-top:18px;border-top:1px solid #E3DAEA;font-family:${LETTER_SANS};font-size:14px;line-height:22px;font-weight:700;color:${PURPLE};text-align:center;">Violation of any rules will invite immediate removal<br>from the community.</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" class="pad" style="padding:44px 56px 0;text-align:center;">
                <p style="margin:0 0 2px;font-family:${LETTER_SANS};font-size:15px;line-height:22px;color:${LETTER_BODY};text-align:center;">See you at the next run,</p>
                <p class="serif" style="margin:0;font-family:${LETTER_SERIF};font-size:22px;line-height:32px;color:${LETTER_INK};text-align:center;">Sidharth</p>
                <p style="margin:2px 0 0;font-family:${LETTER_SANS};font-size:13px;line-height:20px;color:${LETTER_MUTED};text-align:center;">Founder, Stride Run Club</p>
              </td>
            </tr>
            <tr>
              <td class="pad" style="padding:30px 56px 30px;">
                <p style="margin:0;font-family:${LETTER_SANS};font-size:12px;line-height:19px;color:${LETTER_MUTED};text-align:center;">Button not working? Open <a href="${whatsappUrl}" target="_blank" style="color:${PURPLE};text-decoration:underline;word-break:break-all;">${escapeHtml(whatsappUrl)}</a></p>
              </td>
            </tr>
            ${paperFooter()}
            <tr><td style="height:34px;font-size:0;line-height:0;">&nbsp;</td></tr>`

  const subject = 'Welcome to the Stride Run Club community'
  return {
    subject,
    htmlContent: letterDocument({
      title: escapeHtml(subject),
      preheader: 'You&#39;re in. Your application has been shortlisted, and here is your invite to our WhatsApp community.',
      body,
    }),
  }
}

/** An invite-only applicant has been approved — "You're selected for X". */
export function selectedForEventEmail(params: TicketEmailParams): EmailContent {
  return registrationConfirmedEmail({ ...params, variant: 'selected' })
}

type PaymentDueEmailParams = {
  fullName: string | null
  eventName: string
  /** Picks the event's own copy from PAYMENT_DUE_COPY, if it has one. */
  eventSlug: string
  eventDate: string | null
  /** Shown as a time range on the When row when set. */
  eventEndDate?: string | null
  location: string | null
  locationUrl: string | null
  routeUrl: string | null
  bannerUrl: string | null
  amountDuePaise: number
  /** The event page, UTM-tagged. Where the Pay button lives. */
  payUrl: string
}

/**
 * Per-event copy for the payment-due mail, keyed by event slug. An event listed
 * here gets its own subject, preview text, greeting, body and "what's included"
 * list; every other paid invite-only event gets the standard copy below. Copy is
 * HTML, so any `'` is written as `&#39;`.
 */
type PaymentDueCopy = {
  subject: string
  preheader: string
  headline: string
  /** Literal greeting, e.g. "Hello,". Omit to greet by first name. */
  greeting?: string
  paragraphs: string[]
  /** Sub-line under the fee on the details list. */
  feeNote?: string
  includes?: { title: string; items: string[] }
}

const PAYMENT_DUE_COPY: Record<string, PaymentDueCopy> = {
  'the-founders-social': {
    subject: "You're in: Stride Founders' Social",
    preheader: 'Complete the steps to confirm spot',
    headline: 'You&#39;re in',
    greeting: 'Hello,',
    paragraphs: [
      'Congratulations, you made it to The Founders&#39; Social.',
      'This is an exclusive space for founders of all stages to sweat it out together and connect.',
      'As the next step, please confirm your participation by clicking the button below.',
    ],
    feeNote: 'Paid when you confirm your spot',
    includes: {
      title: 'What your ticket includes',
      items: [
        'Access to an invite-only space where founders can mingle, share ideas, and build connections.',
        'A guided walk and workouts led by a certified trainer.',
        'Refreshing eats and beverages.',
        `An opportunity to present to the room as part of the <strong style="color:${PAPER_INK};">&#8216;Teach the Room&#8217;</strong> segment. Get three minutes to share an insight, a lesson, or a hack. The goal is simple: leave knowing something new.`,
      ],
    },
  },
}

/**
 * A paid invite-only application was approved. Not a ticket: no Stride Tag, no
 * calendar button, no wallet pass. The spot only becomes a booking once the
 * runner pays. The button lands on the event page with ?pay=1, which opens the
 * Razorpay payment popup straight away. No em dashes in runner copy.
 */
export function selectedPaymentDueEmail(params: PaymentDueEmailParams): EmailContent {
  const { fullName, eventName, eventSlug, eventDate, eventEndDate, location, locationUrl, routeUrl, bannerUrl, amountDuePaise, payUrl } = params
  const copy = PAYMENT_DUE_COPY[eventSlug]
  const event = escapeHtml(eventName)
  const amount = formatRupees(amountDuePaise)
  const ctaLabel = 'Reserve my spot'

  const posterRow = bannerUrl
    ? `
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:28px;">
                <a href="${payUrl}" target="_blank" style="display:block;">
                  <img src="${bannerUrl}" alt="${event}" width="528" style="display:block;width:100%;max-width:528px;height:auto;border-radius:12px;">
                </a>
              </td>
            </tr>`
    : ''

  const whenRow = paperDetailRow(
    'When',
    eventDate
      ? `${escapeHtml(formatEventDayIST(eventDate))}${paperDetailSub(`${escapeHtml(formatEventTimeIST(eventDate))}${eventEndDate ? ` to ${escapeHtml(formatEventTimeIST(eventEndDate))}` : ''} IST`)}`
      : `<span style="color:${PAPER_MUTED};font-weight:400;">To be announced</span>`,
    true,
  )
  const whereRow = location
    ? paperDetailRow(
        'Where',
        `${escapeHtml(location)}${locationUrl ? paperDetailSub(paperLink(escapeHtml(locationUrl), 'Open in Maps')) : ''}`,
      )
    : ''
  const routeRow = routeUrl
    ? paperDetailRow('Route', paperLink(escapeHtml(routeUrl), 'View the run route'))
    : ''
  const amountRow = copy
    ? paperDetailRow('Entry fee', `${amount}${copy.feeNote ? paperDetailSub(copy.feeNote) : ''}`)
    : paperDetailRow('Amount due', amount)

  const bodyParagraphs = (copy?.paragraphs ?? ['We loved your application and you have been shortlisted.'])
    .map((text, i, all) => `<p style="margin:${i === all.length - 1 ? '0' : '0 0 14px'};font-family:${PAPER_FONT};font-size:16px;line-height:1.68;color:${PAPER_BODY};">${text}</p>`)
    .join('\n                ')

  const includesBlock = copy?.includes
    ? `
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:28px;">
                <p style="margin:0;font-family:${PAPER_FONT};font-size:16px;line-height:1.6;font-weight:650;color:${PAPER_INK};">${copy.includes.title}</p>
                <ul style="margin:10px 0 0;padding:0 0 0 20px;font-family:${PAPER_FONT};font-size:15px;line-height:1.6;color:${PAPER_BODY};">${copy.includes.items
                  .map((item, i, all) => `<li style="margin:${i === all.length - 1 ? '0' : '0 0 8px'};padding:0;">${item}</li>`)
                  .join('')}</ul>
              </td>
            </tr>`
    : ''

  const sheet = `${paperMasthead()}
            <tr>
              <td class="pad" align="center" style="${PAPER_PAD}padding-bottom:20px;text-align:center;">
                <h1 class="h1" style="margin:0;font-family:${DISPLAY_FONT};font-weight:${DISPLAY_WEIGHT};font-size:38px;line-height:1.14;letter-spacing:0.02em;color:${PAPER_INK};text-align:center;">${copy?.headline ?? 'You&#39;re selected'}</h1>
                <p style="margin:10px 0 0;font-family:${PAPER_FONT};font-size:17px;line-height:1.5;color:${PAPER_BODY};text-align:center;">${event}</p>
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:24px;">
                <p style="margin:0 0 14px;font-family:${PAPER_FONT};font-size:16px;line-height:1.65;color:${PAPER_INK};font-weight:600;">${copy?.greeting ?? `Hey ${firstName(fullName)},`}</p>
                ${bodyParagraphs}
              </td>
            </tr>
            ${posterRow}
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${PAPER_INK};border-bottom:1px solid ${PAPER_RULE};">${whenRow}${whereRow}${routeRow}${amountRow}</table>
              </td>
            </tr>
            ${includesBlock}
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:32px;">
                ${paperCta(payUrl, ctaLabel)}
              </td>
            </tr>
            ${paperFooter()}`

  return {
    subject: copy?.subject ?? `You're selected. Complete payment to confirm your spot at ${eventName}`,
    htmlContent: paperDocument({
      title: escapeHtml(copy?.subject ?? `You're selected for ${eventName}`),
      preheader: copy?.preheader ?? `Pay ${amount} to confirm your spot at ${event}.`,
      sheet,
    }),
  }
}

export function registrationConfirmedEmail(params: TicketEmailParams & {
  variant?: TicketVariant
}): EmailContent {
  const { fullName, eventName, eventSlug, eventDate, location, locationUrl, routeUrl, bannerUrl, runnerTag, calendarUrl, confirmationUrl, amountPaidPaise, paymentId, selectedPackages = [], whatsappUrl, variant = 'confirmed' } = params
  const isSelection = variant === 'selected'
  const note = isSelection ? INVITE_NOTES[eventSlug] : undefined
  const mapUrl = note?.locationUrl ?? locationUrl
  const event = escapeHtml(eventName)
  const tag = escapeHtml(runnerTag ?? '—')

  // ── Poster, linked to the ticket page ──────────────────────────────────────
  const posterRow = bannerUrl
    ? `
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:28px;">
                <a href="${confirmationUrl}" target="_blank" style="display:block;">
                  <img src="${bannerUrl}" alt="${event}" width="528" style="display:block;width:100%;max-width:528px;height:auto;border-radius:12px;">
                </a>
              </td>
            </tr>`
    : ''

  // ── The details list: one row per fact, read top to bottom ────────────────
  const whenRow = paperDetailRow(
    'When',
    eventDate
      ? `${escapeHtml(formatEventDayIST(eventDate))}${paperDetailSub(`${escapeHtml(formatEventTimeIST(eventDate))} IST`)}`
      : `<span style="color:${PAPER_MUTED};font-weight:400;">To be announced</span>`,
    true,
  )

  // href escaped like the route link below it. Admin-authored and URL-validated,
  // so this is defence in depth rather than a live hole — but a quote in the
  // value would otherwise close the attribute early. The other hrefs in this
  // file are constants or built from SITE_URL, so they are not the same input.
  const whereRow = location
    ? paperDetailRow(
        'Where',
        `${escapeHtml(location)}${mapUrl ? paperDetailSub(paperLink(escapeHtml(mapUrl), 'Open in Maps')) : ''}`,
      )
    : ''

  // Wording stays provider-neutral: the admin field takes Strava, Komoot or any
  // other link, so naming Strava here would be wrong as often as it was right.
  const routeRow = routeUrl
    ? paperDetailRow('Route', paperLink(escapeHtml(routeUrl), 'View the run route'))
    : ''

  // Package names are admin-authored free text, so every one is escaped.
  const packagesRow = selectedPackages.length > 0
    ? paperDetailRow(
        selectedPackages.length > 1 ? 'Packages' : 'Package',
        selectedPackages
          .map(pkg => `${escapeHtml(pkg.name)} <span style="color:${PAPER_MUTED};font-weight:400;">· ${priceLabel(pkg.amountPaise)}</span>`)
          .join('<br>')
      )
    : ''

  // Free runs carry no payment row at all: "Paid: Free" says nothing.
  const paymentRow = amountPaidPaise != null && amountPaidPaise > 0
    ? paperDetailRow(
        'Paid',
        `${formatRupees(amountPaidPaise)}${
          paymentId
            ? paperDetailSub(`<span style="font-family:${MONO_FONT};font-size:12px;">${escapeHtml(paymentId)}</span>`)
            : ''
        }`
      )
    : ''

  // ── Stride Tag ─────────────────────────────────────────────────────────────
  // The one place yellow is allowed to shout: as a fill, with ink on top at
  // ~11:1. It is what the runner opens this mail at the start line to find, so
  // it gets its own band rather than a row in the panel.
  const tagBand = `
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${YELLOW}" style="background:${YELLOW};border-radius:12px;">
                  <tr>
                    <td align="center" style="padding:20px 22px;text-align:center;">
                      <div style="font-family:${PAPER_FONT};font-size:10px;font-weight:700;letter-spacing:.15em;text-transform:uppercase;color:${BLACK};">Your Stride Tag</div>
                      <div style="font-family:${MONO_FONT};font-size:30px;font-weight:700;letter-spacing:5px;line-height:1.25;color:${BLACK};padding-top:6px;">${tag}</div>
                      <div style="font-family:${PAPER_FONT};font-size:12.5px;line-height:1.5;color:${BLACK};padding-top:6px;">Mention this tag to the organizers to gain entry.</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`

  const calendarCta = calendarUrl
    ? paperGhostCta(
        calendarUrl,
        'Add to Google Calendar',
        `<img src="${ICON_BASE}/google-calendar.png" alt="" width="18" style="display:inline-block;width:18px;height:18px;border:0;vertical-align:-4px;">&nbsp;`
      )
    : ''

  const introParagraphs = note?.intro ?? [
    isSelection
      ? 'We loved your application and have reserved a spot for you.'
      : 'Your spot is confirmed! See you there, with all the energy.',
    isSelection
      ? 'Save the details below for the run.'
      : 'All the important details for this event are given below.',
  ]

  const directionsCta = note?.directionsLabel && mapUrl
    ? paperGhostCta(escapeHtml(mapUrl), note.directionsLabel)
    : ''

  const subject = note?.subject ?? (isSelection ? `You're selected for ${eventName}` : `Ticket for ${eventName}`)

  const sheet = `${paperMasthead()}
            <tr>
              <td class="pad" align="center" style="${PAPER_PAD}padding-bottom:20px;text-align:center;">
                <h1 class="h1" style="margin:0;font-family:${DISPLAY_FONT};font-weight:${DISPLAY_WEIGHT};font-size:38px;line-height:1.14;letter-spacing:0.02em;color:${PAPER_INK};text-align:center;">${
                  isSelection ? 'You&#39;re in' : 'See you at the start line'
                }</h1>
                <p style="margin:10px 0 0;font-family:${PAPER_FONT};font-size:17px;line-height:1.5;color:${PAPER_BODY};text-align:center;">${event}</p>
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:24px;">
                <p style="margin:0 0 14px;font-family:${PAPER_FONT};font-size:16px;line-height:1.65;color:${PAPER_INK};font-weight:600;">Hey ${firstName(fullName)},</p>
                ${introParagraphs
                  .map((text, i) => `<p style="margin:0${i < introParagraphs.length - 1 ? ' 0 14px' : ''};font-family:${PAPER_FONT};font-size:16px;line-height:1.68;color:${PAPER_BODY};">${text}</p>`)
                  .join('')}
              </td>
            </tr>
            ${posterRow}
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${PAPER_INK};border-bottom:1px solid ${PAPER_RULE};">${whenRow}${whereRow}${routeRow}${packagesRow}${paymentRow}</table>
              </td>
            </tr>
            ${isSelection ? paperInviteNote(eventSlug, whatsappUrl) : ''}
            ${tagBand}
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:32px;">
                ${paperCta(confirmationUrl, 'View your ticket')}
                ${directionsCta}
                ${calendarCta}
              </td>
            </tr>
            ${paperFooter()}`

  // The inbox preview line. Deliberately no Stride Tag: it is the entry
  // credential, and the preview pane shows it on a locked screen.
  const preheader = isSelection
    ? `You&#39;re in for ${event}.`
    : `Your spot at ${event} is confirmed.`

  return {
    subject,
    htmlContent: paperDocument({
      title: escapeHtml(subject),
      preheader,
      sheet,
    }),
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Slay Run Club — reporting time
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Slay's own footer. Deliberately slimmer than Stride's — no mascot, no
 * social row, no tagline — because this is a one-off operational mail rather
 * than brand communication. The policy links stay: a bulk send needs a
 * reachable owner and a privacy policy behind it.
 */
function slayFooter(reason = 'You&#39;re receiving this because you registered for this run.'): string {
  const links = [
    { title: 'Privacy Policy', href: `${HOME_URL}/privacy-policy` },
    { title: 'Terms of Service', href: `${HOME_URL}/terms-of-service` },
    { title: 'Contact Us', href: `${HOME_URL}/contact-us` },
  ]
    .map(
      l =>
        `<a href="${l.href}" target="_blank" class="t-muted" style="color:${MUTED};text-decoration:none;">${l.title}</a>`
    )
    .join(`<span class="t-muted" style="color:${DIM};">&nbsp;&nbsp;·&nbsp;&nbsp;</span>`)

  return `
    <tr>
      <td style="padding:0 32px 40px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="border-top:1px solid ${BORDER};">
          <tr>
            <td style="padding:22px 0 0;text-align:center;font-family:${BODY_FONT};font-size:12px;line-height:1.8;">
              ${links}
            </td>
          </tr>
          <tr>
            <td class="t-muted" style="padding:14px 0 0;text-align:center;font-family:${BODY_FONT};font-size:11px;color:${DIM};">
              &copy; ${new Date().getFullYear()} Slay Run Club · Bengaluru<br>
              ${reason}
            </td>
          </tr>
        </table>
      </td>
    </tr>`
}

/**
 * DATE ONLY, in IST — deliberately no clock time. The reporting time is the
 * mail's single answer to "when do I show up", so a second clock on the date
 * row would only compete with it.
 *
 * Null on a missing or unparseable value.
 */
function safeRunDateIST(value: string | null | undefined): string | null {
  if (!value) return null
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return null
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed)
}

/**
 * A labelled row inside the details card. Mirrors the ticket email's shape so
 * the two read as one system, but takes pre-built (already escaped) value HTML
 * because the location row can carry a link.
 */
function slayDetailRow(label: string, valueHtml: string, first = false): string {
  return `
    <tr>
      <td style="padding:${first ? '24px' : '20px'} 28px 0;">
        <p class="t-muted" style="margin:0 0 5px;font-family:${MONO_FONT};font-size:10px;letter-spacing:1.8px;text-transform:uppercase;color:${MUTED};">${label}</p>
        <p class="t" style="margin:0;font-family:${BODY_FONT};font-size:15px;line-height:1.55;color:${TEXT};">${valueHtml}</p>
      </td>
    </tr>`
}

// Zero-width joiners and BOMs, which arrive invisibly in anything pasted out of
// WhatsApp. Harmless to render but they defeat the bullet match below, so they
// come off before the note is parsed.
const INVISIBLES = /[\u200B-\u200D\u2060\uFEFF]/g

/**
 * Renders the instructions block. Blank lines separate paragraphs, and a
 * paragraph whose every line starts with a dash or bullet becomes a real list
 * — pasted checklists are the common case, and a run of `<br>`-joined dashes
 * reads far worse than `<li>`s.
 *
 * `<ul>` needs explicit margin and padding: clients disagree sharply on the
 * defaults, and Outlook drops the indent altogether without them.
 */
function slayNoteBody(note: string): string {
  return note
    .replace(INVISIBLES, '')
    .split(/\n\s*\n/)
    .map(block => block.trim())
    .filter(Boolean)
    .map((block, i) => {
      const spacing = i === 0 ? '0' : '14px 0 0'
      const lines = block.split('\n').map(l => l.trim()).filter(Boolean)
      const isList = lines.length > 0 && lines.every(l => /^[-•*]\s+/.test(l))

      if (isList) {
        const items = lines
          .map(l => l.replace(/^[-•*]\s+/, '').trim())
          .map(
            item =>
              `<li style="margin:0 0 8px;padding:0;">${escapeHtml(item)}</li>`
          )
          .join('')
        return `<ul class="t" style="margin:${spacing};padding:0 0 0 20px;font-family:${BODY_FONT};font-size:14px;line-height:1.6;color:${TEXT};">${items}</ul>`
      }

      return `<p class="t" style="margin:${spacing};font-family:${BODY_FONT};font-size:14px;line-height:1.7;color:${TEXT};">${escapeHtml(block).replace(/\n/g, '<br>')}</p>`
    })
    .join('')
}

export type SlayReportingEmailParams = {
  fullName: string | null
  /** Free text so the roster's own wording survives — "12:15 pm", "12:15 PM". */
  reportingTime: string
  /** Defaults to "Slay Run Club" when no run name is given. */
  runName?: string | null
  /** ISO timestamp. Rendered as an IST date, no clock; omitted when absent. */
  runDate?: string | null
  location: string
  /** Google Maps (or any) link for the location. Plain text when absent. */
  locationUrl?: string | null
  /**
   * The run's poster, at the top of the reporting-time card. Must be JPEG or
   * PNG — Outlook on Windows cannot decode the WebP the events bucket stores,
   * and would show a broken image in the hero.
   * scripts/prepare-event-poster.mjs converts an event's first banner.
   */
  posterUrl?: string | null
  whatsappUrl: string
  /** Instructions. Blank lines split paragraphs; dashed lines become a list. */
  note?: string | null
  /** Heading above the instructions. Defaults to "A quick note". */
  noteTitle?: string | null
}

/**
 * Run-day details for Slay Run Club — one reporting time for the whole field.
 *
 * Sent in bulk from a roster, so every field is treated as untrusted free text
 * and escaped, hrefs included, where an unescaped quote would close the
 * attribute early.
 *
 * The reporting time is the whole reason the mail exists, so it takes the hero
 * slot above the fold rather than a row in the details card.
 */
export function slayReportingTimeEmail(params: SlayReportingEmailParams): EmailContent {
  const {
    fullName, reportingTime, runName, runDate,
    location, locationUrl, posterUrl, whatsappUrl, note, noteTitle,
  } = params

  const run = runName?.trim() || 'Slay Run Club'
  const dateLine = safeRunDateIST(runDate)

  // Bleeds to the card's edges, so its own top corners have to match the
  // card's 14px radius minus the 1px border.
  const posterRow = posterUrl?.trim()
    ? `<tr>
                  <td style="padding:0;">
                    <img src="${escapeHtml(posterUrl.trim())}" alt="${escapeHtml(run)}" width="100%" style="display:block;width:100%;height:auto;border:0;border-radius:13px 13px 0 0;">
                  </td>
                </tr>`
    : ''

  const dateRow = dateLine
    ? slayDetailRow('Date', escapeHtml(dateLine), true)
    : ''

  const locationValue = locationUrl?.trim()
    ? `<a href="${escapeHtml(locationUrl.trim())}" target="_blank" class="slay-a" style="color:${SLAY_PINK_INK};text-decoration:underline;">${escapeHtml(location)}</a> <span class="t-muted" style="font-family:${BODY_FONT};font-size:12px;color:${MUTED};">(opens in Maps)</span>`
    : escapeHtml(location)

  const noteBody = note?.trim() ? slayNoteBody(note) : ''
  const noteCard = noteBody
    ? `
          <tr>
            <td style="padding:28px 32px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="border:1px solid ${BORDER};border-radius:12px;">
                <tr>
                  <td style="padding:22px 26px;">
                    <h3 class="t" style="margin:0 0 12px;font-family:${HEADING_FONT};font-size:17px;line-height:1.35;color:${TEXT};">${escapeHtml(noteTitle?.trim() || 'A quick note')}</h3>
                    ${noteBody}
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
    : ''

  // Lime fill, black label — the logo's pairing inverted, and the only
  // combination in this palette that clears AA at button text size. Unclassed
  // on purpose so dark mode never repaints the on-lime text white.
  const whatsappButton = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:28px auto 0;">
      <tr>
        <td style="background-color:${SLAY_LIME};border-radius:6px;text-align:center;">
          <a href="${escapeHtml(whatsappUrl)}" target="_blank" style="display:block;padding:16px 24px;font-family:${BODY_FONT};font-size:15px;font-weight:bold;letter-spacing:0.3px;color:${BLACK};text-decoration:none;border-radius:6px;">Join the WhatsApp group</a>
        </td>
      </tr>
    </table>`

  const bodyContent = `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="padding:0 0 8px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
          <tr>
            <td style="padding:48px 32px 0;text-align:center;">
              <img src="${SLAY_LOGO_URL}" alt="Slay Run Club" width="176" style="display:inline-block;width:176px;max-width:62%;height:auto;border:0;border-radius:18px;">
            </td>
          </tr>
          <tr>
            <td style="padding:38px 32px 0;text-align:center;">
              <h1 class="t" style="margin:0;font-family:${HEADING_FONT};font-size:32px;line-height:1.25;letter-spacing:-0.5px;font-weight:normal;color:${TEXT};">You&#39;re <strong class="slay-a" style="font-weight:bold;color:${SLAY_PINK_INK};">all set.</strong></h1>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 32px 0;">
              <p class="t" style="margin:0;font-family:${BODY_FONT};font-size:15px;line-height:1.7;color:${TEXT};">Hey ${firstName(fullName)}, here&#39;s everything you need for <strong style="font-weight:bold;">${escapeHtml(run)}</strong>. Everyone reports at the same time — the earlier you arrive, the earlier your wave.</p>
            </td>
          </tr>

          <!-- Hero: the reporting time. The one thing everyone opens this for. -->
          <tr>
            <td style="padding:30px 32px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="border:1px solid ${BORDER};border-radius:14px;">
                ${posterRow}
                <tr>
                  <td style="padding:${posterRow ? '26px 28px 30px' : '30px 28px'};text-align:center;">
                    <p class="t-muted" style="margin:0 0 6px;font-family:${MONO_FONT};font-size:10px;letter-spacing:1.8px;text-transform:uppercase;color:${MUTED};">Reporting time</p>
                    <p class="t" style="margin:0;font-family:${HEADING_FONT};font-size:40px;line-height:1.15;letter-spacing:-1px;color:${TEXT};">${escapeHtml(reportingTime)} <span class="t-muted" style="font-family:${BODY_FONT};font-size:15px;letter-spacing:0;color:${MUTED};">IST</span></p>
                    <p class="t-muted" style="margin:8px 0 0;font-family:${BODY_FONT};font-size:13px;color:${MUTED};">Same for everyone.</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Details -->
          <tr>
            <td style="padding:16px 32px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="border:1px solid ${BORDER};border-radius:14px;">
                ${dateRow}
                ${slayDetailRow('Where', locationValue, !dateRow)}
                <tr><td style="padding:0 28px 26px;"></td></tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:0 32px;">
              ${whatsappButton}
              <p class="t-muted" style="margin:12px 0 0;text-align:center;font-family:${BODY_FONT};font-size:12px;line-height:1.6;color:${MUTED};">All race day updates go out on WhatsApp.</p>
            </td>
          </tr>

          ${noteCard}

          <tr><td style="padding:0 0 44px;"></td></tr>
          ${slayFooter()}
        </table>
      </td>
    </tr>
  </table>`

  return {
    subject: `${run} — reporting time ${reportingTime}`,
    htmlContent: emailDocument(bodyContent),
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Slay Run Club — application approved (paper sheet)
// ─────────────────────────────────────────────────────────────────────────────
// Built on the same paper system as the Stride ticket and welcome mails, so the
// sister clubs read as one family: tinted ground, white sheet, wordmark with a
// short rule, Instrument Serif headline, hairline-free body, one bold panel and
// one full-width button. Only the palette changes. Light only, like the rest of
// the paper system.
//
// Pink is a FILL and a rule here, never body copy (3.98:1 on white); accent copy
// uses SLAY_PINK_INK (5.9:1). The panel is lime with ink text (~15:1) and the
// button is ink with lime text (15.9:1): the Slay site's own pairing.

const SLAY_GROUND = '#F8EEF3' // the pink-tinted canvas around the sheet
const SLAY_INK = '#0B0A0B'
const SLAY_WORDMARK_URL = `${ICON_BASE}/slay-wordmark-pink.png` // uploaded by scripts/upload-slay-logo.mjs

function slayMasthead(): string {
  return `
            <tr>
              <td class="pad" align="center" style="${PAPER_PAD}padding-top:34px;padding-bottom:26px;text-align:center;">
                <a href="${HOME_URL}/join-slay" target="_blank" style="text-decoration:none;">
                  <img src="${SLAY_WORDMARK_URL}" alt="Slay Run Club" width="180" style="display:inline-block;width:180px;max-width:56%;height:auto;border:0;">
                </a>
                <div style="width:46px;height:4px;background:${SLAY_PINK};border-radius:2px;margin:18px auto 0;"></div>
              </td>
            </tr>`
}

/** Primary CTA: ink fill, lime label, rounded-md, full width. */
function slayCta(href: string, label: string): string {
  return `
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td align="center" bgcolor="${SLAY_INK}" style="background:${SLAY_INK};border-radius:6px;">
                      <a href="${escapeHtml(href)}" target="_blank" style="display:block;padding:17px 24px;font-family:${PAPER_FONT};font-size:16px;font-weight:700;letter-spacing:.01em;color:${SLAY_LIME};text-decoration:none;">${label}</a>
                    </td>
                  </tr>
                </table>`
}

/** A next-step card: ink tile with the shared email glyph, title, one line. */
function slayStepCard(icon: string, title: string, bodyHtml: string): string {
  return `
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:12px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PAPER_STONE};border-radius:12px;">
                  <tr>
                    <td style="padding:18px 20px;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td valign="middle" width="40" bgcolor="${SLAY_INK}" style="width:40px;height:40px;background:${SLAY_INK};border-radius:8px;text-align:center;">
                            <img src="${ICON_BASE}/${icon}.png" alt="" width="22" style="display:inline-block;width:22px;height:22px;border:0;vertical-align:middle;">
                          </td>
                          <td width="12" style="width:12px;font-size:0;line-height:0;">&nbsp;</td>
                          <td valign="middle">
                            <div style="font-family:${PAPER_FONT};font-size:16px;font-weight:650;line-height:1.3;color:${PAPER_INK};">${title}</div>
                          </td>
                        </tr>
                      </table>
                      <p style="margin:10px 0 0;font-family:${PAPER_FONT};font-size:14.5px;line-height:1.62;color:${PAPER_BODY};">${bodyHtml}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`
}

function slayPaperFooter(): string {
  const links = [
    { title: 'Slay Run Club', href: `${HOME_URL}/join-slay` },
    { title: 'Stride Run Club', href: HOME_URL },
    { title: 'Privacy Policy', href: `${HOME_URL}/privacy-policy` },
    { title: 'Contact Us', href: `${HOME_URL}/contact-us` },
  ]
    .map(l => `<a href="${l.href}" target="_blank" style="font-family:${PAPER_FONT};font-size:12px;color:${PAPER_MUTED};text-decoration:none;">${l.title}</a>`)
    .join(`<span style="color:${PAPER_RULE};">&nbsp;&nbsp;·&nbsp;&nbsp;</span>`)

  return `
            <tr>
              <td class="pad" style="${PAPER_PAD}">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${PAPER_RULE};">
                  <tr>
                    <td align="center" style="padding:24px 0 0;text-align:center;font-family:${PAPER_FONT};font-size:13px;line-height:1.6;color:${PAPER_MUTED};">
                      Bengaluru&#39;s women-only fitness community.<br>Stride Run Club and Slay Run Club are sister communities.
                    </td>
                  </tr>
                  <tr>
                    <td align="center" style="padding:14px 0 0;text-align:center;font-family:${PAPER_FONT};font-size:12px;line-height:1.9;">${links}</td>
                  </tr>
                  <tr>
                    <td style="padding:22px 0 0;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${PAPER_RULE};">
                        <tr>
                          <td style="padding:18px 0 0;font-family:${PAPER_FONT};font-size:11px;line-height:1.5;color:${PAPER_MUTED};">&copy; ${new Date().getFullYear()} Slay Run Club, Bengaluru<br>You&#39;re receiving this because you applied to join.</td>
                          <td align="right" valign="top" style="padding:18px 0 0;text-align:right;font-family:${DISPLAY_FONT};font-weight:${DISPLAY_WEIGHT};font-size:19px;line-height:1.4;color:${SLAY_PINK_INK};">Slay every move.</td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`
}

export type SlayInviteApprovedEmailParams = {
  fullName: string | null
  /** The Slay WhatsApp community invite link. Private: only approved applicants get it. */
  whatsappUrl: string
}

/**
 * Sent once, when an admin approves a /join-slay application in the Slay
 * Approvals tab. Its one job is the WhatsApp community link, so the lime panel
 * and the button both point at it, above the fold. No em dashes in member copy.
 */
export function slayInviteApprovedEmail(params: SlayInviteApprovedEmailParams): EmailContent {
  const { fullName, whatsappUrl } = params

  const sheet = `${slayMasthead()}
            <tr>
              <td class="pad" align="center" style="${PAPER_PAD}padding-bottom:22px;text-align:center;">
                <h1 class="h1" style="margin:0;font-family:${DISPLAY_FONT};font-weight:${DISPLAY_WEIGHT};font-size:38px;line-height:1.12;letter-spacing:-0.005em;color:${PAPER_INK};text-align:center;">You&#39;re in</h1>
                <p style="margin:10px 0 0;font-family:${PAPER_FONT};font-size:17px;line-height:1.5;color:${PAPER_BODY};text-align:center;">Welcome to Slay Run Club</p>
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:24px;">
                <p style="margin:0 0 14px;font-family:${PAPER_FONT};font-size:16px;line-height:1.65;color:${PAPER_INK};font-weight:600;">Hey ${firstName(fullName)},</p>
                <p style="margin:0 0 14px;font-family:${PAPER_FONT};font-size:16px;line-height:1.68;color:${PAPER_BODY};">We loved your application. You&#39;re now part of a community of women who show up for themselves and each other.</p>
                <p style="margin:0;font-family:${PAPER_FONT};font-size:16px;line-height:1.68;color:${PAPER_BODY};">Everything happens on WhatsApp, so that&#39;s your next stop.</p>
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:16px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${SLAY_LIME}" style="background:${SLAY_LIME};border-radius:12px;">
                  <tr>
                    <td align="center" style="padding:24px 22px;text-align:center;">
                      <div style="font-family:${PAPER_FONT};font-size:10px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:${SLAY_INK};">Your invite</div>
                      <div style="margin:8px 0 0;font-family:${DISPLAY_FONT};font-weight:${DISPLAY_WEIGHT};font-size:28px;line-height:1.15;color:${SLAY_INK};">The Slay WhatsApp community</div>
                      <div style="margin:8px 0 0;font-family:${PAPER_FONT};font-size:13.5px;line-height:1.55;color:${SLAY_INK};">Every social run, fitness experience and workshop is announced here first.</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:10px;">
                ${slayCta(whatsappUrl, 'Join the WhatsApp community')}
              </td>
            </tr>
            <tr>
              <td class="pad" align="center" style="${PAPER_PAD}padding-bottom:30px;text-align:center;font-family:${PAPER_FONT};font-size:12.5px;line-height:1.5;color:${PAPER_MUTED};">
                This invite is just for you. Please don&#39;t share the link.
              </td>
            </tr>
            <tr>
              <td class="pad" style="${PAPER_PAD}padding-bottom:14px;">
                <div style="font-family:${PAPER_FONT};font-size:11px;font-weight:700;letter-spacing:.15em;text-transform:uppercase;color:${PAPER_MUTED};">What happens next</div>
              </td>
            </tr>
            ${slayStepCard('footprints', 'Pick your first experience', 'Social runs, bungee, Pilates, spin, bedazzling and more. We host 2&#8211;3 a month, and every level is welcome.')}
            ${slayStepCard('circle-user-round', 'Come as you are', 'Plenty of women join without knowing anyone. Say hi in the group and you&#39;ll have running buddies by the first meet.')}
            <tr><td style="height:18px;font-size:0;line-height:0;">&nbsp;</td></tr>
            ${slayPaperFooter()}`

  return {
    subject: "You're in! Welcome to Slay Run Club",
    htmlContent: paperDocument({
      title: 'Welcome to Slay Run Club',
      preheader: 'Your application is approved. Here is your invite to the Slay WhatsApp community.',
      sheet,
      ground: SLAY_GROUND,
    }),
  }
}
