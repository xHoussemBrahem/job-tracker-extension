// popup.js

const DEFAULT_API = 'http://localhost:8080'

// ── DOM refs ─────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id)

const views = {
  notJob:  $('view-not-job'),
  form:    $('view-form'),
  success: $('view-success'),
  apiDown: $('view-api-down'),
}

const dot          = $('status-dot')
const scrapeStatus = $('scrape-status')
const errorMsg     = $('error-msg')
const btnSave      = $('btn-save')
const btnText      = $('btn-text')
const btnSpinner   = $('btn-spinner')

// Form fields
const fields = {
  company:   $('f-company'),
  role:      $('f-role'),
  location:  $('f-location'),
  salaryMin: $('f-salary-min'),
  salaryMax: $('f-salary-max'),
  notes:     $('f-notes'),
  url:       $('f-url'),
  date:      $('f-date'),
}

// Settings
const apiUrlInput = $('api-url-input')
const btnSaveUrl  = $('btn-save-url')

// ── State ─────────────────────────────────────────────────────────────────────
let apiBase = DEFAULT_API
let currentTab = null
let isLinkedInJob = false

// ── Helpers ───────────────────────────────────────────────────────────────────

function showView(name) {
  Object.values(views).forEach(v => v.classList.add('hidden'))
  views[name].classList.remove('hidden')
}

function setDot(state) {
  dot.className = `dot dot-${state}`
  dot.title = state === 'ok' ? 'API connected' : state === 'error' ? 'API unreachable' : 'Checking...'
}

function showError(msg) {
  errorMsg.textContent = msg
  errorMsg.classList.remove('hidden')
}

function hideError() {
  errorMsg.classList.add('hidden')
}

function setSaving(isSaving) {
  btnSave.disabled = isSaving
  btnText.textContent = isSaving ? 'Saving...' : 'Save Application'
  btnSpinner.classList.toggle('hidden', !isSaving)
}

// ── API helpers ───────────────────────────────────────────────────────────────

async function checkApi() {
  try {
    const res = await fetch(`${apiBase}/actuator/health`, {
      signal: AbortSignal.timeout(4000)
    })
    if (res.ok) {
      setDot('ok')
      return true
    }
  } catch (_) {}
  // Try the applications endpoint directly as fallback
  try {
    const res = await fetch(`${apiBase}/api/v1/applications/stats`, {
      signal: AbortSignal.timeout(4000)
    })
    if (res.ok) {
      setDot('ok')
      return true
    }
  } catch (_) {}
  setDot('error')
  return false
}

async function saveApplication(payload) {
  const res = await fetch(`${apiBase}/api/v1/applications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const detail = body.detail || body.message || body.error || `HTTP ${res.status}`
    throw new Error(detail)
  }
  return res.json()
}

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
  // Load saved API URL
  const stored = await chrome.storage.local.get('apiBase')
  if (stored.apiBase) {
    apiBase = stored.apiBase
  }
  apiUrlInput.value = apiBase

  // Get current tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  currentTab = tab

  // Check if we're on a LinkedIn jobs page
  isLinkedInJob = tab?.url?.includes('linkedin.com/jobs/')

  // Check API health in parallel
  const apiOk = await checkApi()

  if (!apiOk) {
    showView('apiDown')
    return
  }

  if (!isLinkedInJob) {
    showView('notJob')
    return
  }

  // We're on a LinkedIn job page — try to extract data
  showView('form')
  await tryAutoFill()
}

async function tryAutoFill(retries = 3) {
  try {
    const data = await chrome.tabs.sendMessage(currentTab.id, { type: 'GET_JOB_DATA' })
    if (data) {
      if (data.title)    fields.role.value     = data.title
      if (data.company)  fields.company.value  = data.company
      if (data.location) fields.location.value = data.location
      if (data.url)      fields.url.value      = data.url
      if (data.salary) {
        // Try to parse salary range from string like "MYR 5,000 - 9,000"
        const nums = data.salary.match(/[\d,]+/g)
        if (nums && nums.length >= 2) {
          fields.salaryMin.value = nums[0].replace(/,/g, '')
          fields.salaryMax.value = nums[1].replace(/,/g, '')
        }
      }

      // Show auto-fill indicator if we got at least title + company
      if (data.title && data.company) {
        scrapeStatus.classList.remove('hidden')
      }
    }
  } catch (err) {
    // Content script not injected yet (page still loading) — that's fine
    // User can fill manually
    console.log('Auto-fill attempt failed:', err.message)
    if (retries > 0) {
      setTimeout(() => tryAutoFill(retries - 1), 800)
    }
  }

  // Always set today's date
  fields.date.value = new Date().toISOString().slice(0, 10)
  // Set job URL from tab if content script didn't provide it
  if (!fields.url.value && currentTab?.url) {
    fields.url.value = currentTab.url
  }
}

// ── Save handler ──────────────────────────────────────────────────────────────

async function handleSave() {
  hideError()

  const company = fields.company.value.trim()
  const role    = fields.role.value.trim()

  if (!company) { showError('Company name is required.'); fields.company.focus(); return }
  if (!role)    { showError('Role / title is required.'); fields.role.focus(); return }

  const payload = {
    company,
    role,
    appliedAt: fields.date.value || new Date().toISOString().slice(0, 10),
    location:  fields.location.value.trim() || null,
    jobUrl:    fields.url.value.trim() || null,
    notes:     fields.notes.value.trim() || null,
    salaryMin: fields.salaryMin.value ? parseInt(fields.salaryMin.value) : null,
    salaryMax: fields.salaryMax.value ? parseInt(fields.salaryMax.value) : null,
  }

  setSaving(true)

  try {
    await saveApplication(payload)

    // Show success
    $('success-company').textContent = company
    $('success-role').textContent    = role
    showView('success')

  } catch (err) {
    showError(err.message || 'Failed to save. Check the API is running.')
    setSaving(false)
  }
}

// ── Event listeners ───────────────────────────────────────────────────────────

btnSave.addEventListener('click', handleSave)

// Allow Enter key in inputs to submit
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && views.form && !views.form.classList.contains('hidden')) {
    handleSave()
  }
})

// Retry button (API down view)
$('btn-retry').addEventListener('click', async () => {
  setDot('dot-checking')
  await init()
})

// Open tracker in new tab
$('btn-view-tracker').addEventListener('click', () => {
  chrome.tabs.create({ url: 'http://localhost:3000' })
})

// Save another — reset form
$('btn-save-another').addEventListener('click', () => {
  fields.company.value   = ''
  fields.role.value      = ''
  fields.location.value  = ''
  fields.salaryMin.value = ''
  fields.salaryMax.value = ''
  fields.notes.value     = ''
  fields.url.value       = ''
  scrapeStatus.classList.add('hidden')
  hideError()
  setSaving(false)
  showView('form')
  tryAutoFill()
})

// Save custom API URL
btnSaveUrl.addEventListener('click', async () => {
  const val = apiUrlInput.value.trim().replace(/\/$/, '')
  if (!val) return
  apiBase = val
  await chrome.storage.local.set({ apiBase: val })
  btnSaveUrl.textContent = '✓'
  setTimeout(() => { btnSaveUrl.textContent = 'Save' }, 1500)
  setDot('checking')
  await checkApi()
})

// ── Start ─────────────────────────────────────────────────────────────────────
init()
