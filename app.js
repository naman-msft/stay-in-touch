(() => {
  'use strict';

  const cfg = Object.assign(
    { mode: 'swa', apiUrl: '/api/contact', appsScriptUrl: '' },
    window.STAY_IN_TOUCH || {},
  );
  if (cfg.mode === 'apps-script') {
    // Older name for 'static', with the script URL in apiUrl.
    cfg.mode = 'static';
    cfg.appsScriptUrl = cfg.appsScriptUrl || cfg.apiUrl;
  }

  const NAMAN_EMAIL = 'naman10parikh@gmail.com';
  // Until Naman's last day the pre-filled email also copies his work inbox, which closes on Jan 1, 2027.
  const WORK_CC = 'namanparikh@microsoft.com';
  const WORK_CC_UNTIL = Date.parse('2027-01-01T00:00:00-08:00');
  // The only place a static copy of this page ever posts to: a Google Apps Script web app.
  const APPS_SCRIPT_RE =
    /^https:\/\/script\.google\.com\/(?:macros|a\/macros\/[A-Za-z0-9.-]+)\/s\/[A-Za-z0-9_-]+\/exec$/;

  // Buttons back to the internal farewell pages. Their addresses arrive as ?map= and ?news=, so no
  // internal host name lives in this file. Only https links with exactly these paths are shown.
  const PEOPLE_LINKS = {
    map: '/agent-pm/people/naman-parikh',
    news: '/agent-pm/people/naman-parikh-newsletter',
  };

  function peopleLink(raw, path) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      return '';
    }
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    if (url.pathname !== path && url.pathname !== `${path}/`) return '';
    return url.origin + url.pathname;
  }

  const params = new URLSearchParams(window.location.search);
  for (const [key, path] of Object.entries(PEOPLE_LINKS)) {
    const href = params.has(key) ? peopleLink(params.get(key), path) : '';
    if (!href) continue;
    for (const link of document.querySelectorAll(`a[data-link="${key}"]`)) {
      link.href = href;
      link.hidden = false;
    }
  }

  const form = document.getElementById('contact-form');
  if (!form) return;

  const join = document.getElementById('join');
  const thanks = document.getElementById('thanks');
  const thanksTitle = document.getElementById('thanks-title');
  const status = document.getElementById('form-status');
  const fallback = document.getElementById('mailto-fallback');
  const submit = form.querySelector('button[type="submit"]');
  const submitLabel = submit.textContent;
  const emailInput = form.elements.namedItem('email');
  const workHint = document.getElementById('email-work');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const FIELDS = ['name', 'email', 'howWeKnow', 'phone', 'linkedin', 'note', 'consent'];
  // Same rules as api/src/lib/validate.js and Code.gs. A static page can't read the Apps Script
  // answer, so anything the script would refuse has to be caught here.
  const LIMITS = { name: 100, email: 254, phone: 32, linkedin: 200, howWeKnow: 200, note: 1000 };
  const EMAIL_RE =
    /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
  const PHONE_RE = /^\+?[0-9 ().-]{5,32}$/;
  const LINKEDIN_HANDLE_RE = /^@?[A-Za-z0-9][A-Za-z0-9-]{1,99}$/;
  const LINKEDIN_START_RE = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*linkedin\.com/i;
  const WORK_RE = /@([a-z0-9-]+\.)*microsoft\.com$/i;
  // Some mail apps refuse very long mailto links.
  const MAX_MAILTO = 2000;

  const field = (name) => form.elements.namedItem(name);
  const errorEl = (name) => document.getElementById(`${name}-error`);
  const scriptUrl = appsScriptUrl();

  function appsScriptUrl() {
    const url = String(cfg.appsScriptUrl || '').trim();
    if (url && !APPS_SCRIPT_RE.test(url)) {
      console.warn('config.js: appsScriptUrl is not an Apps Script /exec URL, so the form uses email.');
      return '';
    }
    return url;
  }

  function setError(name, message) {
    const input = field(name);
    const el = errorEl(name);
    if (el) el.textContent = message || '';
    if (!input) return;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  function clearErrors() {
    FIELDS.forEach((name) => setError(name, ''));
    setStatus('');
  }

  function collect() {
    const data = {};
    for (const name of FIELDS) {
      const el = field(name);
      if (el) data[name] = el.type === 'checkbox' ? el.checked : el.value.trim();
    }
    data.website = field('website').value;
    return data;
  }

  function cleanLine(value) {
    return String(value || '')
      .normalize('NFC')
      .replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanNote(value) {
    return String(value || '')
      .normalize('NFC')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /** A canonical https LinkedIn URL, '' when empty, or null when a server would refuse it. */
  function normalizeLinkedIn(raw) {
    const s = cleanLine(raw);
    if (!s) return '';
    if (LINKEDIN_HANDLE_RE.test(s)) return `https://www.linkedin.com/in/${s.replace(/^@/, '')}`;
    if (!LINKEDIN_START_RE.test(s)) return null;
    let url;
    try {
      url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    } catch {
      return null;
    }
    if (!/(^|\.)linkedin\.com$/i.test(url.hostname) || url.username || url.password || url.port) {
      return null;
    }
    url.protocol = 'https:';
    url.hash = '';
    url.search = '';
    const out = url.toString();
    return out.length <= LIMITS.linkedin ? out : null;
  }

  /** The values the way the servers store them. */
  function tidy(data) {
    return {
      name: cleanLine(data.name),
      email: cleanLine(data.email).toLowerCase(),
      phone: cleanLine(data.phone),
      linkedin: normalizeLinkedIn(data.linkedin),
      howWeKnow: cleanLine(data.howWeKnow),
      note: cleanNote(data.note),
    };
  }

  function validate(data) {
    const v = tidy(data);
    const errors = {};
    if (!v.name) errors.name = "I'll need a name. Nicknames welcome.";
    else if (v.name.length > LIMITS.name) errors.name = "That's a lot of name. Keep it under 100 characters.";
    const at = v.email.lastIndexOf('@');
    if (!v.email) errors.email = 'Your personal email is the whole point. Pop it in?';
    else if (v.email.length > LIMITS.email || at < 1 || at > 64 || !EMAIL_RE.test(v.email)) {
      errors.email = 'That email looks a little off. Mind checking it?';
    }
    if (v.phone) {
      const digits = v.phone.replace(/\D/g, '').length;
      if (v.phone.length > LIMITS.phone || !PHONE_RE.test(v.phone) || digits < 5 || digits > 20) {
        errors.phone = 'Digits, spaces, dashes and a leading + only, please.';
      }
    }
    if (v.linkedin === null) errors.linkedin = 'That does not look like a LinkedIn link or handle.';
    if (v.howWeKnow.length > LIMITS.howWeKnow) errors.howWeKnow = 'Short version please. Under 200 characters.';
    if (v.note.length > LIMITS.note) errors.note = 'Love the enthusiasm. Keep the note under 1,000 characters.';
    if (!data.consent) errors.consent = "Tick the box so I know it's okay to keep this.";
    return errors;
  }

  function showErrors(errors) {
    let first = null;
    for (const [name, message] of Object.entries(errors || {})) {
      setError(name, message);
      if (!first && field(name)) first = field(name);
    }
    if (first) {
      const details = first.closest('details');
      if (details) details.open = true;
      first.focus();
    }
  }

  /** A pre-filled email to Naman listing what the visitor entered. */
  function mailtoHref(data) {
    const v = tidy(data);
    const head = [`Name: ${v.name}`, `Email: ${v.email}`];
    if (v.phone) head.push(`Phone: ${v.phone}`);
    if (v.linkedin) head.push(`LinkedIn: ${v.linkedin}`);
    if (v.howWeKnow) head.push(`How we know each other: ${v.howWeKnow}`);
    const subject = encodeURIComponent(`Staying in touch: ${v.name}`);
    const build = (note) => {
      const lines = note ? [...head, '', 'Note:', ...note.split('\n')] : head;
      const body = encodeURIComponent([...lines, '', 'Sent from the stay-in-touch page.'].join('\r\n'));
      const cc = Date.now() < WORK_CC_UNTIL ? `cc=${WORK_CC}&` : '';
      return `mailto:${NAMAN_EMAIL}?${cc}subject=${subject}&body=${body}`;
    };
    let href = build(v.note);
    let note = Array.from(v.note);
    while (href.length > MAX_MAILTO && note.length) {
      note = note.slice(0, Math.floor(note.length * 0.8));
      href = build(`${note.join('')}... (cut to fit an email link)`);
    }
    return href;
  }

  function openMailto(href) {
    const link = document.createElement('a');
    link.href = href;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
  }

  async function send(data) {
    const gs = window.google && window.google.script && window.google.script.run;
    if (cfg.mode === 'apps-script-embedded' && gs) {
      return new Promise((resolve, reject) => {
        gs.withSuccessHandler(resolve).withFailureHandler(reject).submitContact(data);
      });
    }
    if (cfg.mode === 'static') {
      if (data.website) return { ok: true };
      // Apps Script takes a text/plain POST from any origin without a CORS preflight. Its answer is
      // opaque under no-cors, so a fetch that resolves is the only success signal there is.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        await fetch(scriptUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(data),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
      return { ok: true };
    }
    const res = await fetch(cfg.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    let body = {};
    try {
      body = await res.json();
    } catch {
      body = {};
    }
    if (!res.ok) body.ok = false;
    return body;
  }

  function reveal(id, visible) {
    const el = document.getElementById(id);
    if (el) el.hidden = !visible;
    return el;
  }

  function showThanks(name, mailto) {
    const first = String(name || '').split(/\s+/)[0];
    if (first) thanksTitle.textContent = `Done, ${first}. You're officially hard to lose.`;
    reveal('thanks-sent', !mailto);
    reveal('thanks-mailto', Boolean(mailto));
    reveal('thanks-again', Boolean(mailto));
    const again = document.getElementById('mailto-again');
    if (again && mailto) again.href = mailto;
    join.hidden = true;
    thanks.classList.add('is-visible');
    thanks.focus({ preventScroll: true });
    thanks.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  function finish(data, mailto) {
    form.reset();
    setWorkHint(false);
    if (fallback) fallback.hidden = true;
    showThanks(data.name, mailto);
  }

  let pending = null;

  function offerMailto(data) {
    if (!fallback) return;
    pending = data;
    fallback.href = mailtoHref(data);
    fallback.hidden = false;
  }

  if (fallback) {
    fallback.addEventListener('click', () => {
      const data = pending;
      const href = fallback.href;
      // The link opens the email app; switch to the thank-you state right after.
      if (data) setTimeout(() => finish(data, href), 0);
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors();
    if (fallback) fallback.hidden = true;
    const data = collect();
    const errors = validate(data);
    if (Object.keys(errors).length) {
      showErrors(errors);
      setStatus('A couple of fields need a look.', true);
      return;
    }

    if (cfg.mode === 'static' && !scriptUrl) {
      // No backend: the visitor's own email app sends the details, straight to Naman.
      const href = mailtoHref(data);
      if (!data.website) openMailto(href);
      finish(data, href);
      return;
    }

    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
    submit.textContent = 'Sending...';
    try {
      const result = await send(data);
      if (result && result.ok) {
        finish(data, '');
        return;
      }
      if (result && result.errors) showErrors(result.errors);
      setStatus((result && result.message) || 'Something hiccuped. Try again in a minute?', true);
    } catch {
      setStatus('Could not reach the server. Try again, or email your details to me instead.', true);
      offerMailto(data);
    } finally {
      submit.disabled = false;
      submit.removeAttribute('aria-busy');
      submit.textContent = submitLabel;
    }
  });

  function setWorkHint(visible) {
    workHint.hidden = !visible;
    const ids = ['email-hint', visible ? 'email-work' : null, 'email-error'].filter(Boolean);
    emailInput.setAttribute('aria-describedby', ids.join(' '));
  }

  emailInput.addEventListener('input', () => {
    setWorkHint(WORK_RE.test(emailInput.value.trim()));
  });

  form.addEventListener('input', (event) => {
    if (fallback) fallback.hidden = true;
    const name = event.target && event.target.name;
    if (name && errorEl(name) && errorEl(name).textContent) setError(name, '');
  });

  if (window.location.hash === '#thanks') {
    join.hidden = true;
    thanks.classList.add('is-visible');
  }
})();
