// content.js — v3
// LinkedIn logged-in view renders job details AFTER page load via React.
// Strategy:
//   1. Use MutationObserver to wait for job detail panel to render
//   2. Extract from DOM once stable selectors are present
//   3. Fall back to JSON-LD on public/guest pages
//   4. Cache result so popup gets data instantly on click

let cachedData = null

// ── JSON-LD extraction (works on public pages) ─────────────────────────────

function extractFromJsonLd() {
  const scripts = document.querySelectorAll('script[type="application/ld+json"]')
  for (const script of scripts) {
    try {
      const data = JSON.parse(script.textContent)
      const items = Array.isArray(data) ? data : [data]
      for (const item of items) {
        if (item['@type'] === 'JobPosting') {
          return {
            title:    item.title                        || '',
            company:  item.hiringOrganization?.name    || '',
            location: formatLocation(item.jobLocation) || '',
            salary:   formatSalary(item.baseSalary)    || '',
          }
        }
      }
    } catch (_) {}
  }
  return null
}

function formatLocation(jobLocation) {
  if (!jobLocation) return ''
  const loc  = Array.isArray(jobLocation) ? jobLocation[0] : jobLocation
  const addr = loc?.address
  if (!addr) return ''
  return [addr.addressLocality, addr.addressRegion, addr.addressCountry]
    .filter(Boolean).join(', ')
}

function formatSalary(baseSalary) {
  if (!baseSalary) return ''
  const val = baseSalary.value
  if (!val) return ''
  const cur = baseSalary.currency || ''
  if (val.minValue && val.maxValue) return `${cur} ${val.minValue} - ${val.maxValue}`
  if (val.value) return `${cur} ${val.value}`
  return ''
}

// ── DOM extraction (logged-in view) ───────────────────────────────────────
// LinkedIn's logged-in job panel uses these stable selectors as of 2026.
// The job detail panel is inside .jobs-search__job-details or similar.

function domText(...selectors) {
  for (const sel of selectors) {
    try {
      const el = document.querySelector(sel)
      if (el) {
        const t = (el.innerText || el.textContent || '').trim()
        // Ignore very long strings (these are full descriptions, not labels)
        if (t && t.length > 0 && t.length < 200) return t
      }
    } catch (_) {}
  }
  return ''
}

function extractFromDom() {
  // ── Title ──────────────────────────────────────────────────────────────
  // LinkedIn logged-in: job title is in one of these
  const title = domText(
    // New unified top card (2024+)
    '.job-details-jobs-unified-top-card__job-title h1',
    '.job-details-jobs-unified-top-card__job-title a',
    // Older logged-in panel
    '.jobs-unified-top-card__job-title h2',
    '.jobs-unified-top-card__job-title a',
    // Newest variant (spotted 2025)
    'h1.t-24',
    'h2.t-24',
    // Public page
    'h1.top-card-layout__title',
    'h1',
    'h2',
  )

  // ── Company ────────────────────────────────────────────────────────────
  const company = domText(
    '.job-details-jobs-unified-top-card__company-name a',
    '.job-details-jobs-unified-top-card__company-name',
    '.jobs-unified-top-card__company-name a',
    '.jobs-unified-top-card__company-name',
    // New 2025 variant — company name in subtitle
    '.job-details-jobs-unified-top-card__primary-description a',
    'a.topcard__org-name-link',
    '.topcard__org-name-link',
  )

  // ── Location ──────────────────────────────────────────────────────────
  // This is the tricky one. In the logged-in view, location sits in a
  // description line just below the title, often as a span inside a div
  // that contains "Company · Location · Job type"
  // We grab the full primary description line then parse it.

  let location = ''

  // Strategy A: direct location selectors
  location = domText(
    // 2025 unified card — location is a tvm__text span
    '.job-details-jobs-unified-top-card__primary-description-container .tvm__text:nth-child(1)',
    '.job-details-jobs-unified-top-card__primary-description-container .tvm__text',
    // Older selectors
    '.jobs-unified-top-card__bullet',
    '.jobs-unified-top-card__workplace-type',
    'span.topcard__flavor--bullet',
  )

  // Strategy B: parse the subtitle line "Company · Location · On-site/Remote"
  if (!location) {
    const subtitleEl = document.querySelector(
      '.job-details-jobs-unified-top-card__primary-description,' +
      '.job-details-jobs-unified-top-card__primary-description-without-tagline,' +
      '.jobs-unified-top-card__primary-description'
    )
    if (subtitleEl) {
      const text = subtitleEl.innerText || ''
      // Format is usually: "Company · Location · On-site · X applicants"
      const parts = text.split('·').map(s => s.trim()).filter(Boolean)
      // Location is typically the 2nd part (index 1) after company
      // but skip if it matches the company we already found
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i]
        if (
          part !== company &&
          part.length > 2 &&
          part.length < 80 &&
          !part.match(/^\d+/) &&        // not a number (applicant count)
          !part.match(/ago$/i) &&        // not "X days ago"
          !part.match(/applicant/i) &&   // not applicant count
          !part.match(/^(on.?site|remote|hybrid)$/i)  // not work type
        ) {
          location = parts[0]
          break
        }
      }
    }
  }

  // Strategy C: look for any element containing city-like text near the title
  // if (!location) {
  //   const allTvm = document.querySelectorAll('.tvm__text, [class*="subtitle"] span, [class*="description"] span')
  //   for (const el of allTvm) {
  //     const t = (el.innerText || '').trim()
  //     // Heuristic: location-like string — contains comma or known MY/SG cities
  //     if (
  //       t.length > 3 && t.length < 80 &&
  //       (t.includes(',') || /kuala lumpur|petaling|selangor|cyberjaya|penang|singapore|kl\b/i.test(t))
  //     ) {
  //       location = t
  //       break
  //     }
  //   }
  // }

  return { title, company, location, salary: '' }
}

// ── Main extract ───────────────────────────────────────────────────────────

function extractJobData() {
  // Try JSON-LD first (stable, works on public pages)
  const jsonLd = extractFromJsonLd()

  // Try DOM extraction
  const dom = extractFromDom()

  // Merge: prefer JSON-LD fields but fill gaps from DOM
  const title    = jsonLd?.title    || dom.title    || ''
  const company  = jsonLd?.company  || dom.company  || ''
  const location = jsonLd?.location || dom.location || ''
  const salary   = jsonLd?.salary   || ''

  // Clean job URL
  let url = window.location.href
  try {
    // Handle both /jobs/view/ID and /jobs/search/?currentJobId=ID
    const viewMatch   = url.match(/\/jobs\/view\/(\d+)/)
    const searchMatch = url.match(/currentJobId=(\d+)/)
    const jobId       = (viewMatch || searchMatch)?.[1]
    if (jobId) url = `https://www.linkedin.com/jobs/view/${jobId}/`
  } catch (_) {}

  return { title, company, location, salary, url }
}

// ── MutationObserver — wait for job panel to render ───────────────────────
// LinkedIn loads job details asynchronously. We watch the DOM for the
// job title element to appear, then cache the extracted data.

let observerActive = false

function startObserver() {
  if (observerActive) return
  observerActive = true

  const observer = new MutationObserver(() => {
    // Check if job detail panel has rendered by looking for title-like elements
    const hasTitle = !!(
      document.querySelector('.job-details-jobs-unified-top-card__job-title') ||
      document.querySelector('.jobs-unified-top-card__job-title') ||
      document.querySelector('h1.top-card-layout__title') ||
      document.querySelector('h1.t-24')
    )

    if (hasTitle) {
      // Wait a tiny bit for the rest of the panel to fill in
      setTimeout(() => {
        const data = extractJobData()
        if (data.title || data.company) {
          cachedData = data
        }
      }, 400)
    }
  })

  observer.observe(document.body, {
    childList: true,
    subtree:   true,
  })
}

// Also try immediately in case page was already loaded
setTimeout(() => {
  const data = extractJobData()
  if (data.title || data.company) cachedData = data
}, 800)

// Start watching for dynamic changes (navigation within LinkedIn SPA)
startObserver()

// Re-extract on URL changes (LinkedIn is a SPA — URL changes without page reload)
let lastUrl = location.href
new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl   = location.href
    cachedData = null   // clear cache for new job
    setTimeout(() => {
      const data = extractJobData()
      if (data.title || data.company) cachedData = data
    }, 1200)            // give React time to render new job
  }
}).observe(document, { subtree: true, childList: true })

// ── Message listener ───────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'GET_JOB_DATA') {
    if (cachedData) {
      sendResponse(cachedData)
    } else {
      // Not cached yet — extract now with a small wait
      setTimeout(() => {
        const data = extractJobData()
        cachedData = data
        sendResponse(data)
      }, 500)
    }
  }
  return true
})
