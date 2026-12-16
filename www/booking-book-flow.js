(() => {
  'use strict';

  const APP_ORIGIN = 'https://app.a-esthetic.de';
  const API_BASE = `${APP_ORIGIN}/api/mobile`;
  const { appointmentStatus, isUpcoming, appointmentChevron, renderNextAppointment } = window.APlusAppointmentUI;
  const statusLabels = {
    new: 'Bestätigung ausstehend',
    confirmed: 'Bestätigt',
    cancelled: 'Storniert',
    completed: 'Abgeschlossen',
    no_show: 'Nicht erschienen',
    expired: 'Vergangen',
  };
  const token = () => localStorage.getItem('aplus_token') || '';
  const esc = (value = '') => String(value)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
  const clinicDateKey = date => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(x => [x.type,x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  };

  async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (token()) headers.Authorization = `Bearer ${token()}`;
    const response = await fetch(`${API_BASE}${path}`, { cache: 'no-store', ...options, headers });
    let body = {};
    try { body = await response.json(); } catch (_) {}
    if (!response.ok || body.ok === false) {
      const error = new Error(body.error || 'request_failed');
      error.body = body;
      error.status = response.status;
      throw error;
    }
    return body;
  }

  function treatmentIcon(name = '') {
    const n = name.toLowerCase();
    if (n.includes('botox')) return '<svg viewBox="0 0 24 24"><path d="m7.2 16.8 8.9-8.9M13.7 5.8l4.5 4.5M15.8 3.7l4.5 4.5M6 15.8l2.2 2.2-2.7 2.7-2.2-2.2L6 15.8Z"/><path d="m3.8 20.2-1.9 1.9M18.2 3.7 20 1.9"/></svg>';
    if (n.includes('hyal')) return '<svg viewBox="0 0 24 24"><path d="M12 2.7S6.4 9.2 6.4 14a5.6 5.6 0 0 0 11.2 0C17.6 9.2 12 2.7 12 2.7Z"/><path d="M9.2 14.3c.3 1.6 1.3 2.5 2.8 2.8"/></svg>';
    if (n.includes('laser') || n.includes('haar')) return '<svg viewBox="0 0 24 24"><path d="M4 19 14.2 8.8M15.8 3.3v3.4M14.1 5h3.4M19.5 8.5l1.8 1.8M18.6 13h2.6"/><path d="m4.2 14.8 5 5-2 2-5-5 2-2Z"/></svg>';
    if (n.includes('infusion')) return '<svg viewBox="0 0 24 24"><path d="M8 3h8v3.2a4 4 0 0 1-1 2.7l-1.4 1.5v7.1H10.4v-7.1L9 8.9a4 4 0 0 1-1-2.7V3Z"/><path d="M9 6h6M12 17.5v3.7M9.5 21.2h5"/></svg>';
    if (n.includes('micro') || n.includes('rf')) return '<svg viewBox="0 0 24 24"><path d="M5 5h14v14H5zM9 5v14M15 5v14M5 9h14M5 15h14"/></svg>';
    if (n.includes('skin')) return '<svg viewBox="0 0 24 24"><path d="M10.2 3.2S6 8.2 6 11.7a4.2 4.2 0 0 0 8.4 0c0-3.5-4.2-8.5-4.2-8.5Z"/><path d="M18 13v6M15 16h6"/></svg>';
    return '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="8.5"/></svg>';
  }

  function serviceCategory(name='') {
    const value=String(name).toLowerCase();
    if (/botox|hyaluron|lippen|skinbooster|gesicht|haut|beratung|kontroll|microneedling/.test(value)) return 'face';
    if (/haar|körper|body|lipolyse/.test(value)) return 'body';
    if (/infusion|wellness|vitamin|analyse/.test(value)) return 'wellness';
    return 'all';
  }


  function serviceImage(name='') {
    const value=String(name).toLowerCase().trim();
    if (value.includes('kontroll')) return './assets/site/kontrolltermin.png';
    if (value.includes('beratung')) return './assets/site/erstberatung.png';
    if (value.includes('botox')) {
      if (value.includes('bestand')) return './assets/site/botox-bestandspatient.png';
      return './assets/site/botox-neupatient.png';
    }
    if (value.includes('hyal')) return './assets/site/hyaluron-premium.png';
    if (value.includes('infusion') || value.includes('vitamin')) return './assets/site/infusion-premium.png';
    if (value.includes('lipolyse') || value.includes('fett-weg') || value.includes('fett weg')) return './assets/site/injektionslipolyse.png';
    if (value.includes('microneedling') || value.includes('micro needling') || value.includes('rf')) return './assets/site/rf-microneedling-premium.png';
    if (value.includes('laser') || value.includes('haarentfernung')) return './assets/site/laser-haarentfernung.png';
    if (value.includes('skinbooster') || value.includes('skin booster')) return './assets/site/skinbooster.png';
    if (value.includes('prp') || value.includes('eigenblut')) return './assets/site/prp.png';
    return './assets/site/clinic.jpg';
  }

  const providerPhotos = {
    'Frau Ariane Regaei': 'https://book.a-esthetic.de/static/booking/staff/ariane-regaei.jpg?v=e0a400ebbcee',
    'Qamar Hameed': 'https://book.a-esthetic.de/static/booking/staff/doctor-male.jpg',
  };

  const stateFor = () => ({
    data: null,
    manageable: null,
    profile: null,
    service: null,
    staff: null,
    startsAt: '',
    slotLabel: '',
    dateLabel: '',
    availability: [],
    dayIndex: 0,
    requestId: 0,
    availabilityAbort: null,
    availabilityStart: '',
    availabilityOffset: 0,
    expandedAppointment: null,
    bookingAttempt: null,
    changingAppointment: null,
  });

  function formatDay(key) {
    const date = new Date(`${key}T12:00:00Z`);
    return {
      weekday: new Intl.DateTimeFormat('de-DE', { timeZone:'UTC', weekday: 'long' }).format(date),
      short: new Intl.DateTimeFormat('de-DE', { timeZone:'UTC', weekday: 'short' }).format(date).replace('.', ''),
      day: new Intl.DateTimeFormat('de-DE', { timeZone:'UTC', day: '2-digit' }).format(date),
      month: new Intl.DateTimeFormat('de-DE', { timeZone:'UTC', month: 'short' }).format(date).replace('.', ''),
      full: new Intl.DateTimeFormat('de-DE', { timeZone:'UTC', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(date),
    };
  }

  function timeLabel(value) {
    return new Intl.DateTimeFormat('de-DE', { timeZone:'Europe/Berlin', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
  }

  function appointmentRows(items = [], manageable = null) {
    if (!items.length) return '<p class="book-empty">Noch keine Termine.</p>';
    const allowed = new Map((manageable?.appointments || []).map(item => [String(item.id), item]));
    const cutoff = Number(manageable?.change_deadline_hours || 24);
    const dateFormat = new Intl.DateTimeFormat('de-DE', { timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit' });
    const now = Date.now();
    const sorted = [...items].sort((a, b) => {
      const aActive = isUpcoming(a, now);
      const bActive = isUpcoming(b, now);
      return Number(bActive) - Number(aActive) ||
        (Date.parse(a.starts_at) - Date.parse(b.starts_at)) * (aActive ? 1 : -1);
    });
    const descriptions = {
      new: 'Deine Anfrage ist bei der Praxis eingegangen und wartet noch auf die Bestätigung.',
      confirmed: 'Dieser Termin wurde bestätigt.',
      cancelled: 'Dieser Termin findet nicht mehr statt.',
    };
    return sorted.map((item, index) => {
      const status = appointmentStatus(item);
      const active = isUpcoming(item, now);
      const displayStatus = !active && ['new', 'confirmed'].includes(status) ? 'expired' : status;
      const statusText = Object.hasOwn(statusLabels, displayStatus) ? statusLabels[displayStatus] : 'Status offen';
      const editable = allowed.get(String(item.id));
      const date = Number.isFinite(Date.parse(item.starts_at)) ? dateFormat.format(new Date(item.starts_at)) + ' Uhr' : '—';
      const explain = Object.hasOwn(descriptions, displayStatus) ? descriptions[displayStatus] : '';
      const id = esc(item.id);
      const detailsId = `book-appointment-details-${index}`;
      const actions = active && editable?.change_allowed === true
        ? `<div class="book-appointment-actions">
            <button type="button" class="book-cancel-start" data-start-reschedule>Termin verschieben</button>
            <button type="button" class="book-cancel-start" data-start-cancel>Termin stornieren</button>
          </div>
          <div class="book-cancel-confirm" data-cancel-confirmation hidden>
            <p>Diesen Termin wirklich stornieren?</p>
            <div class="book-cancel-actions"><button type="button" data-confirm-cancel="${id}">Ja, Termin stornieren</button>
            <button type="button" data-dismiss-cancel>Termin behalten</button></div>
          </div>`
        : active && editable
          ? `<p class="book-cancel-deadline">Online-Änderungen sind bis ${cutoff} Stunden vor Terminbeginn möglich. Danach hilft dir die Praxis weiter.</p>`
          : '';
      return `<article class="book-appointment-row ${active?'is-upcoming':'is-history'}" data-appointment-id="${id}">
        <button type="button" class="book-appointment-open" data-open-appointment="${id}" aria-expanded="false" aria-controls="${detailsId}">
          <span class="book-appointment-summary"><strong>${esc(item.service || 'Behandlung')}</strong><small>${esc(date)}</small></span>
          <span class="book-appointment-right">
            <span class="book-appointment-status-label status-${Object.hasOwn(statusLabels, displayStatus) ? displayStatus : 'unknown'}">${statusText}</span>
            <span class="book-appointment-chevron">${appointmentChevron}</span>
          </span>
        </button>
        <div id="${detailsId}" class="book-appointment-details" data-appointment-details hidden>
          <dl><div><dt>Behandler</dt><dd>${esc(item.staff || 'Wird von der Praxis zugewiesen')}</dd></div></dl>
          ${explain ? `<p class="book-appointment-explanation">${esc(explain)}</p>` : ''}${actions}
        </div>
      </article>`;
    }).join('');
  }

  const AVAILABILITY_HORIZON = 91;
  const AVAILABILITY_PAGE_SIZE = 30;
  function availabilityDate(start, offset) {
    const date = new Date(start + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  }

  async function loadAvailability(state, root, append = false) {
    const { service, staff, changingAppointment } = state;
    if (!root || !service || !staff || (append && state.availabilityAbort)) return;
    const today = clinicDateKey(new Date());
    if (append && state.availabilityStart !== today) append = false;
    const id = ++state.requestId;
    state.availabilityAbort?.abort();
    const controller = new AbortController();
    state.availabilityAbort = controller;
    const timeout = setTimeout(() => controller.abort(), 30000);
    if (!append) {
      state.availability = [];
      state.startsAt = '';
      state.availabilityOffset = 0;
      state.availabilityStart = today;
      state.dayIndex = 0;
      root.innerHTML = '<div class="book-slot-empty">Freie Termine werden geladen …</div>';
    } else {
      const button = root.querySelector('[data-more-dates]');
      if (button) { button.disabled = true; button.textContent = 'Weitere Termine werden geprüft …'; }
      root.querySelector('[data-availability-notice]')?.replaceChildren();
    }
    const offset = state.availabilityOffset;
    const days = Math.min(AVAILABILITY_PAGE_SIZE, AVAILABILITY_HORIZON - offset);
    const day = availabilityDate(state.availabilityStart, offset);
    const exclude = changingAppointment ? '&exclude_appointment_id=' + encodeURIComponent(changingAppointment.id) : '';
    try {
      // Load only one canonical backend window initially; additional windows
      // are explicitly requested by the customer, never fetched in parallel.
      const data = await api(`/slots/?service_id=${encodeURIComponent(service.id)}&staff_id=${encodeURIComponent(staff.id)}&day=${encodeURIComponent(day)}&days=${days}${exclude}`, {
        signal: controller.signal, aplusSilent: true,
      });
      if (!Array.isArray(data.days) || data.range_days !== days || data.days.length !== days ||
          data.days.some((item, index) => !item || item.date !== availabilityDate(day, index) || !Array.isArray(item.slots))) {
        throw new Error('invalid_availability_range');
      }
      if (id !== state.requestId || !root.isConnected) return;
      const groups = data.days.map(item => ({
        date: item.date,
        slots: item.slots.filter(slot => !changingAppointment ||
          Number(staff.id) !== Number(changingAppointment.staff_id) ||
          Date.parse(slot) !== Date.parse(changingAppointment.starts_at)),
      })).filter(item => item.slots.length);
      state.availability = [...state.availability, ...groups];
      state.availabilityOffset = offset + days;
      // A customer may choose an existing time while more dates load. Do
      // not clear their selected time or interfere with the confirmation step.
      const selected = state.startsAt;
      renderAvailability(state, root);
      state.startsAt = selected;
    } catch (error) {
      if (id !== state.requestId || !root.isConnected) return;
      const message = error.status === 401
        ? 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.'
        : 'Die freien Termine konnten gerade nicht geladen werden.';
      const notice = document.createElement('div');
      notice.className = 'book-error';
      notice.setAttribute('role', 'alert');
      notice.textContent = message;
      if (append) {
        const button = root.querySelector('[data-more-dates]');
        if (button) { button.disabled = false; button.textContent = 'Weitere Termine erneut prüfen'; }
        root.querySelector('[data-availability-notice]')?.replaceChildren(notice);
      } else {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'book-back';
        retry.textContent = 'Erneut versuchen';
        retry.addEventListener('click', () => void loadAvailability(state, root));
        notice.append(document.createElement('br'), retry);
        root.replaceChildren(notice);
      }
    } finally {
      clearTimeout(timeout);
      if (state.availabilityAbort === controller) state.availabilityAbort = null;
    }
  }

  function renderAvailability(state, root) {
    const more = state.availabilityOffset < AVAILABILITY_HORIZON;
    const footer = more ? '<div data-availability-notice aria-live="polite"></div><button class="book-back" type="button" data-more-dates>Weitere Termine prüfen</button>' : '';
    if (!state.availability.length) {
      root.innerHTML = '<div class="book-slot-empty book-slot-empty-card">' + (more ?
        'Im bisher geprüften Zeitraum sind keine freien Online-Termine verfügbar.' :
        'Im gesamten Buchungszeitraum sind aktuell keine freien Online-Termine verfügbar.') + '</div>' + footer;
    } else {
      root.innerHTML = `
      <div class="book-availability-picker">
        <div class="book-date-carousel-shell">
          <button class="book-date-nav" type="button" data-date-prev aria-label="Vorherige Tage">‹</button>
          <div class="book-date-rail" data-date-rail>
            ${state.availability.map((day, index) => {
              const label = formatDay(day.date);
              return `<button type="button" class="book-date-chip ${index === state.dayIndex ? 'is-active' : ''}" data-day-index="${index}"><span>${esc(label.short)}</span><strong>${esc(label.day)}</strong><small>${esc(label.month)}</small><em>${day.slots.length}</em></button>`;
            }).join('')}
          </div>
          <button class="book-date-nav" type="button" data-date-next aria-label="Nächste Tage">›</button>
        </div>
        <div class="book-time-panel">
          <div class="book-time-panel-head"><div><span>Freie Zeiten</span><strong data-selected-day-title></strong></div><small data-selected-day-count></small></div>
          <div class="book-time-grid" data-time-slots></div>
        </div>
      </div>` + footer;
      const rail = root.querySelector('[data-date-rail]');
      root.querySelector('[data-date-prev]')?.addEventListener('click', () => rail.scrollBy({ left: -260, behavior: 'smooth' }));
      root.querySelector('[data-date-next]')?.addEventListener('click', () => rail.scrollBy({ left: 260, behavior: 'smooth' }));
      root.querySelectorAll('[data-day-index]').forEach(button => button.addEventListener('click', () => selectDay(state, root, Number(button.dataset.dayIndex))));
      selectDay(state, root, state.dayIndex, false);
    }
    root.querySelector('[data-more-dates]')?.addEventListener('click', () => void loadAvailability(state, root, true));
  }

  function selectDay(state, root, index, scroll = true) {
    const day = state.availability[index];
    if (!day) return;
    state.dayIndex = index;
    state.startsAt = '';
    const label = formatDay(day.date);
    root.querySelectorAll('.book-date-chip').forEach((button, i) => button.classList.toggle('is-active', i === index));
    const title = root.querySelector('[data-selected-day-title]');
    const count = root.querySelector('[data-selected-day-count]');
    const times = root.querySelector('[data-time-slots]');
    if (title) title.textContent = `${label.weekday}, ${label.day}. ${label.month}`;
    if (count) count.textContent = `${day.slots.length} freie ${day.slots.length === 1 ? 'Zeit' : 'Zeiten'}`;
    if (times) {
      times.innerHTML = day.slots.map(slot => `<button type="button" class="book-slot" data-slot="${esc(slot)}">${esc(timeLabel(slot))}</button>`).join('');
      times.querySelectorAll('[data-slot]').forEach(button => button.addEventListener('click', () => {
        state.startsAt = button.dataset.slot;
        state.slotLabel = timeLabel(state.startsAt);
        state.dateLabel = label.full;
        showStep(root.closest('[data-book-root]'), 4);
        renderSummary(state, root.closest('[data-book-root]'));
      }));
    }
    if (scroll) root.querySelector(`.book-date-chip[data-day-index="${index}"]`)?.scrollIntoView({ behavior:'smooth', block:'nearest', inline:'center' });
  }

  function showStep(host, step, scroll=true) {
    host.querySelectorAll('[data-book-step]').forEach(section => section.classList.toggle('is-active', Number(section.dataset.bookStep) === step));
    host.querySelectorAll('[data-book-progress]').forEach(dot => {
      const n = Number(dot.dataset.bookProgress);
      dot.classList.toggle('is-active', n === Math.min(step, 4));
      dot.classList.toggle('is-done', step > n);
    });
    host.querySelector('.book-progress').hidden = step === 5;
    if(scroll)host.scrollIntoView({ block: 'start' });
    host.dispatchEvent(new Event('aplus-booking-navigation',{bubbles:true}));
  }

  function renderSummary(state, host) {
    const target = host.querySelector('[data-book-summary]');
    if (!target) return;
    target.innerHTML = `
      <div class="book-summary-row"><span>Behandlung</span><strong>${esc(state.service?.name || '')}</strong></div>
      <div class="book-summary-row"><span>Dauer</span><strong>${Number(state.service?.duration_minutes) > 0 ? `${Number(state.service.duration_minutes)} Min.` : 'Auf Anfrage'}</strong></div>
      <div class="book-summary-row"><span>Behandler</span><strong>${esc(state.staff?.name || '')}</strong></div>
      <div class="book-summary-row"><span>Datum</span><strong>${esc(state.dateLabel)}</strong></div>
      <div class="book-summary-row"><span>Uhrzeit</span><strong>${esc(state.slotLabel)}</strong></div>`;
  }

  async function mount(form) {
    if (!form || form.dataset.bookExact === '1') return;
    form.dataset.bookExact = '1';
    form.dataset.modernBooking = '1';
    form.dataset.doctolibFlow = '1';

    const card = form.closest('.booking-request-card');
    if (!card) return;
    card.classList.add('book-booking-card-host');
    card.innerHTML = '<div class="book-slot-empty">Terminbuchung wird geladen …</div>';

    const state = stateFor();
    try {
      const [data, profile] = await Promise.all([
        api('/booking/'),
        api('/profile/').catch(() => null),
      ]);
      state.data = data;
      state.profile = profile;
    } catch (_) {
      card.innerHTML = '<div class="book-error">Die Terminbuchung konnte nicht geladen werden. Bitte versuchen Sie es erneut.</div>';
      return;
    }

    if (!card.isConnected) return;
    const profileData = state.profile?.profile || {};
    const memberName = String(profileData.name || '').trim();
    const nameParts = memberName.split(/\s+/).filter(Boolean);
    const firstName = String(profileData.first_name || (nameParts.length > 1 ? nameParts.slice(0, -1).join(' ') : (nameParts[0] || ''))).trim();
    const lastName = String(profileData.last_name || (nameParts.length > 1 ? nameParts[nameParts.length - 1] : '')).trim();
    const email = profileData.email || '';
    const phone = profileData.phone || '';

    card.innerHTML = `
      <div data-next-card></div>
      <section class="book-my-appointments" aria-labelledby="book-appointments-title">
        <h2 id="book-appointments-title">Deine Termine</h2>
        <div data-appointment-status role="status"></div>
        <div data-appointments></div>
      </section>
      <div class="book-flow" data-book-root>
        <div class="book-progress" aria-label="Buchungsfortschritt">
          <span class="book-progress-dot is-active" data-book-progress="1">1</span><span class="book-progress-line"></span>
          <span class="book-progress-dot" data-book-progress="2">2</span><span class="book-progress-line"></span>
          <span class="book-progress-dot" data-book-progress="3">3</span><span class="book-progress-line"></span>
          <span class="book-progress-dot" data-book-progress="4">4</span>
        </div>

        <section class="book-step is-active" data-book-step="1">
          <div class="book-step-head"><h2>Behandlung wählen</h2></div>
          <div class="book-service-filters" data-service-filters>
            <button type="button" class="is-active" data-service-filter="all">Alle</button>
            <button type="button" data-service-filter="face">Gesicht</button>
            <button type="button" data-service-filter="body">Körper</button>
            <button type="button" data-service-filter="wellness">Wellness</button>
          </div>
          <div class="book-choice-grid" data-services></div>
        </section>

        <section class="book-step" data-book-step="2">
          <button class="book-back" type="button" data-back="1">← Zurück</button>
          <div class="book-step-head"><h2>Ärztin oder Arzt wählen</h2></div>
          <div class="book-choice-grid book-staff-grid" data-staff></div>
        </section>

        <section class="book-step" data-book-step="3">
          <button class="book-back" type="button" data-back="2">← Zurück</button>
          <div class="book-step-head"><h2>Freien Termin wählen</h2></div>
          <div data-slots></div>
        </section>

        <section class="book-step" data-book-step="4">
          <button class="book-back" type="button" data-back="3">← Zurück</button>
          <div class="book-step-head"><h2 data-review-title>Deine Kontaktdaten</h2></div>
          <form class="book-details-form" data-confirm-form>
            <fieldset class="book-booking-fields" data-booking-fields>
            <div class="book-field-row">
              <label>Vorname<input value="${esc(firstName)}" readonly></label>
              <label>Nachname<input value="${esc(lastName)}" readonly></label>
            </div>
            <div class="book-field-row">
              <label>E-Mail<input type="email" value="${esc(email)}" readonly></label>
              <label>Telefon<input name="phone" type="tel" value="${esc(phone)}" maxlength="40" placeholder="+49 …"></label>
            </div>
            <div class="book-consent-stack">
              <label class="book-privacy-check"><input name="marketing" type="checkbox" checked><span>Ich möchte Informationen zu Aktionen, Angeboten und Neuigkeiten von A+ Esthetic erhalten. Diese Einwilligung ist freiwillig und jederzeit mit Wirkung für die Zukunft widerrufbar.</span></label>
              <label class="book-privacy-check"><input name="terms" type="checkbox" required><span>Ich akzeptiere die <a href="${APP_ORIGIN}/nutzungsbedingungen/">Nutzungsbedingungen</a> für die Terminorganisation.</span></label>
              <label class="book-privacy-check"><input name="privacy" type="checkbox" required><span>Ich stimme der Verarbeitung meiner Angaben zur Terminorganisation zu und habe die <a href="${APP_ORIGIN}/datenschutz/">Datenschutzhinweise</a> gelesen.</span></label>
            </div>
            </fieldset>
            <div class="book-summary" data-book-summary></div>
            <div class="book-confirm-error" data-booking-error role="alert" hidden></div>
            <button class="book-primary" type="submit">Jetzt Termin buchen</button>
          </form>
        </section>

        <section class="book-step book-success" data-book-step="5" aria-labelledby="book-result-title">
          <span class="book-success-mark" data-result-icon aria-hidden="true"></span>
          <h2 id="book-result-title" tabindex="-1"></h2>
          <p data-result-description></p>
          <div class="book-summary" data-success-summary></div>
          <button class="book-primary" type="button" data-result-appointments>Zu deinen Terminen</button>
        </section>
      </div>`;

    const nextCard = card.querySelector('[data-next-card]');
    const appointmentsList = card.querySelector('[data-appointments]');
    const appointmentFeedback = card.querySelector('[data-appointment-status]');
    let feedbackTimer;
    let mutationInFlight = false;
    const setFeedback = (message = '', kind = '', retry = false) => {
      clearTimeout(feedbackTimer);
      appointmentFeedback.replaceChildren();
      if (!message.trim() || !card.isConnected) return;
      const notice = document.createElement('div');
      notice.className = `book-appointment-status is-${kind}`;
      notice.textContent = message;
      if (retry) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'book-cancel-reload';
        button.textContent = 'Erneut versuchen';
        button.addEventListener('click', () => {
          setFeedback();
          void reloadCancellations();
        });
        notice.append(button);
      }
      appointmentFeedback.append(notice);
      if (kind === 'success') feedbackTimer = setTimeout(() => setFeedback(), 5000);
    };
    const findRow = id => [...appointmentsList.children].find(row => row.dataset.appointmentId === String(id));
    const setExpanded = (row, expanded) => {
      row.querySelector('[data-open-appointment]').setAttribute('aria-expanded', String(expanded));
      row.querySelector('[data-appointment-details]').hidden = !expanded;
      if (!expanded) {
        const controls = row.querySelector('[data-cancel-confirmation]');
        if (controls) controls.hidden = true;
      }
    };
    const openAppointment = (row, expanded = true) => {
      const previous = findRow(state.expandedAppointment);
      if (previous && previous !== row) setExpanded(previous, false);
      setExpanded(row, expanded);
      state.expandedAppointment = expanded ? row.dataset.appointmentId : null;
    };
    const paintAppointments = () => {
      if (!card.isConnected) return;
      nextCard.innerHTML = renderNextAppointment(state.data);
      const items = state.data.appointments || [];
      const next = state.data.next_appointment;
      const includeNext = next && isUpcoming(next) && !items.some(item => String(item.id) === String(next.id));
      appointmentsList.innerHTML = appointmentRows(includeNext ? [...items, next] : items, state.manageable);
      const expanded = findRow(state.expandedAppointment);
      if (expanded) setExpanded(expanded, true);
    };
    const applyAppointment = item => {
      const items = state.data.appointments || [];
      const id = String(item.id);
      state.data.appointments = items.some(row => String(row.id) === id)
        ? items.map(row => String(row.id) === id ? { ...row, ...item } : row)
        : [item, ...items];
      paintAppointments();
    };
    const refreshAppointments = async () => {
      const fresh = await api('/booking/').catch(() => null);
      if (Array.isArray(fresh?.appointments)) {
        state.data = fresh;
        paintAppointments();
      }
    };
    const reloadCancellations = async () => {
      try {
        state.manageable = await api('/booking/manageable/');
        paintAppointments();
      } catch (_) {
        state.manageable = null;
        paintAppointments();
        setFeedback('Die Terminoptionen konnten nicht geladen werden.', 'error', true);
      }
    };
    paintAppointments();
    nextCard.addEventListener('click', event => {
      const button = event.target.closest('[data-next-appointment]');
      if (!button) return;
      const row = findRow(button.dataset.nextAppointment);
      if (row) {
        openAppointment(row);
        row.querySelector('[data-open-appointment]').focus({ preventScroll: true });
        row.scrollIntoView({ block: 'nearest' });
      } else {
        resetBooking();
      }
    });
    appointmentsList.addEventListener('click', async event => {
      const target = event.target.closest('button');
      if (!target || target.disabled) return;
      const row = target.closest('[data-appointment-id]');
      if (!row) return;
      const controls = row.querySelector('[data-cancel-confirmation]');
      if (target.hasAttribute('data-open-appointment')) {
        openAppointment(row, target.getAttribute('aria-expanded') !== 'true');
        return;
      }
      if (target.hasAttribute('data-start-reschedule')) {
        const item = state.manageable?.appointments.find(item => String(item.id) === row.dataset.appointmentId);
        if (item?.change_allowed) {
          const service = state.data.services.find(service => Number(service.id) === Number(item.service_id));
          if (!service) {
            setFeedback('Diese Behandlung lässt sich online nicht verschieben. Bitte kontaktiere die Praxis.', 'error');
            return;
          }
          chooseStaff(service, item);
        }
        return;
      }
      if (target.hasAttribute('data-start-cancel')) {
        if (controls) controls.hidden = false;
        return;
      }
      if (target.hasAttribute('data-dismiss-cancel')) {
        if (controls) controls.hidden = true;
        return;
      }
      if (!target.hasAttribute('data-confirm-cancel') || mutationInFlight) return;
      mutationInFlight = true;
      const id = target.dataset.confirmCancel;
      target.disabled = true;
      target.textContent = 'Wird storniert …';
      setFeedback();
      try {
        const result = await api('/booking/'+encodeURIComponent(id)+'/change/', {
          method:'POST',
          body:JSON.stringify({ action:'cancel' })
        });
        if (!result.ok || result.action !== 'cancel') throw new Error('cancel_not_confirmed');
        document.dispatchEvent(new Event('aplus:booking-changed'));
        if (!card.isConnected) return;
        state.manageable.appointments = state.manageable.appointments.filter(item => String(item.id) !== String(id));
        applyAppointment({ id, status: 'Storniert', status_code: 'cancelled' });
        findRow(id)?.querySelector('[data-open-appointment]').focus({ preventScroll: true });
        setFeedback('Dein Termin wurde storniert.', 'success');
        await refreshAppointments();
      } catch (error) {
        target.disabled = false;
        target.textContent = 'Ja, Termin stornieren';
        setFeedback(error.body?.message ||
          (error.message === 'change_deadline_passed'
            ? 'Die Stornierungsfrist ist abgelaufen. Bitte kontaktiere die Praxis.'
            : 'Die Stornierung konnte nicht bestätigt werden. Bitte erneut versuchen.'), 'error');
      } finally {
        mutationInFlight = false;
      }
    });
    void reloadCancellations();

    const host = card.querySelector('[data-book-root]');
    const services = host.querySelector('[data-services]');
    services.innerHTML = state.data.services.length ? state.data.services.map(service => {
      const duration = Number(service.duration_minutes);
      const durationLabel = Number.isFinite(duration) && duration > 0 ? `${duration} Min.` : 'Dauer auf Anfrage';
      return `
      <button type="button" class="book-choice-card book-treatment-card has-site-visual" data-service-id="${service.id}" data-service-category="${serviceCategory(service.name)}">
        <span class="book-treatment-media" data-service-image="${esc(serviceImage(service.name))}"></span>
        <div class="book-treatment-content">
          <div class="book-treatment-title-row">
            <strong>${esc(service.name)}</strong>
            <span class="book-duration-badge" data-service-duration>${esc(durationLabel)}</span>
          </div>
          <p>Dein Termin wird individuell auf die Behandlung abgestimmt.</p>
          <div class="book-meta"><span class="book-duration-fallback">${esc(durationLabel)}</span><span>${esc(service.price_label || '')}</span></div>
        </div>
      </button>`;
    }).join('') : '<div class="book-slot-empty">Zurzeit sind keine Online-Termine freigeschaltet.</div>';

    const treatmentMedia = [...services.querySelectorAll('[data-service-image]')];
    const loadTreatmentMedia = node => {
      if (!node || node.dataset.imageLoaded === '1') return;
      const source = node.dataset.serviceImage;
      if (!source) return;
      node.style.backgroundImage = `url("${source.replaceAll('"','%22')}")`;
      node.dataset.imageLoaded = '1';
    };
    treatmentMedia.slice(0, 2).forEach(loadTreatmentMedia);
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          loadTreatmentMedia(entry.target);
          observer.unobserve(entry.target);
        });
      }, { rootMargin: '220px 0px' });
      treatmentMedia.slice(2).forEach(node => observer.observe(node));
    } else {
      treatmentMedia.forEach(loadTreatmentMedia);
    }

    const filters=host.querySelector('[data-service-filters]');
    const applyServiceFilter = (filterButton) => {
      if (!filters || !filterButton) return;
      const filter = filterButton.dataset.serviceFilter || 'all';
      filters.querySelectorAll('[data-service-filter]').forEach(item => {
        item.classList.toggle('is-active', item === filterButton);
        item.setAttribute('aria-pressed', item === filterButton ? 'true' : 'false');
      });
      services.querySelectorAll('[data-service-id]').forEach(card => {
        const category = card.dataset.serviceCategory || 'all';
        const visible = filter === 'all' || category === filter;
        card.hidden = !visible;
        card.setAttribute('aria-hidden', visible ? 'false' : 'true');
        // Several late visual layers give treatment cards an explicit display
        // value. Force the filtered state inline so those layers cannot make a
        // hidden card visible again on Android WebView.
        if (visible) card.style.removeProperty('display');
        else card.style.setProperty('display', 'none', 'important');
      });
    };
    filters?.querySelectorAll('[data-service-filter]').forEach(filterButton => {
      filterButton.setAttribute('aria-pressed', filterButton.classList.contains('is-active') ? 'true' : 'false');
      filterButton.addEventListener('click', () => applyServiceFilter(filterButton));
    });

    const bookingForm = host.querySelector('[data-confirm-form]');
    const bookingError = host.querySelector('[data-booking-error]');
    const submit = bookingForm.querySelector('button[type="submit"]');
    const fields = bookingForm.querySelector('[data-booking-fields]');
    const resetBooking = () => {
      if (mutationInFlight) return;
      state.requestId++;
      state.availabilityAbort?.abort();
      state.service = null;
      state.staff = null;
      state.startsAt = '';
      state.availability = [];
      state.bookingAttempt = null;
      state.changingAppointment = null;
      setFeedback();
      showStep(host, 1);
    };
    let selectStaff;
    const chooseStaff = (service, changingAppointment = null, scroll=true) => {
      if (mutationInFlight || !service) return false;
      state.requestId++;
      state.availabilityAbort?.abort();
      state.service = service;
      state.staff = null;
      state.startsAt = '';
      state.changingAppointment = changingAppointment;
      bookingError.hidden = true;
      fields.hidden = fields.disabled = Boolean(changingAppointment);
      bookingForm.toggleAttribute('data-confirm-form', !changingAppointment);
      host.querySelector('[data-review-title]').textContent = changingAppointment ? 'Neuen Termin prüfen' : 'Deine Kontaktdaten';
      submit.disabled = false;
      submit.textContent = changingAppointment ? 'Termin verschieben' : 'Jetzt Termin buchen';
      const staffRoot = host.querySelector('[data-staff]');
      const eligible = state.data.staff.filter(item => (item.service_ids || []).map(Number).includes(Number(service.id)));
      staffRoot.innerHTML = eligible.length ? eligible.map(item => {
        const initials = item.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('');
        const photo = providerPhotos[item.name];
        return `<button type="button" class="book-choice-card book-staff-card" data-staff-id="${item.id}"><span class="book-staff-avatar">${photo ? `<img src="${esc(photo)}" alt="${esc(item.name)}">` : esc(initials)}</span><span class="book-staff-copy"><strong>${esc(item.name)}</strong><span class="book-doctor-badge">${item.name.toLowerCase().includes('frau') ? 'Ärztin' : 'Arzt'}</span><small>Ästhetische Medizin</small></span><span class="book-staff-arrow">›</span></button>`;
      }).join('') : '<div class="book-slot-empty">Für diese Behandlung sind aktuell keine Online-Termine freigeschaltet.</div>';
      selectStaff=async (id, scroll=true)=>{
        const staff=eligible.find(item=>Number(item.id)===Number(id));
        if(!staff)return false;
        state.staff=staff;
        state.startsAt='';
        showStep(host,3,scroll);
        await loadAvailability(state,host.querySelector('[data-slots]'));
        return true;
      };
      staffRoot.querySelectorAll('[data-staff-id]').forEach(button=>button.addEventListener('click',()=>void selectStaff(button.dataset.staffId)));
      showStep(host,2,scroll);
      return true;
    };
    services.querySelectorAll('[data-service-id]').forEach(button => button.addEventListener('click', () => {
      const service = state.data.services.find(item => Number(item.id) === Number(button.dataset.serviceId));
      chooseStaff(service);
    }));
    host.querySelectorAll('[data-back]').forEach(button => button.addEventListener('click', () => {
      if (mutationInFlight) return;
      const step = Number(button.dataset.back);
      if (step === 1) resetBooking();
      else showStep(host, step);
    }));

    const showBookingError = (message, chooseNewTime = false) => {
      if (!bookingError) return;
      bookingError.textContent = message;
      bookingError.hidden = false;
      if (chooseNewTime) {
        const pickAgain = document.createElement('button');
        pickAgain.type = 'button';
        pickAgain.className = 'book-error-change-time';
        pickAgain.textContent = 'Andere Uhrzeit wählen';
        pickAgain.addEventListener('click', async () => {
          bookingError.hidden = true;
          showStep(host, 3);
          await loadAvailability(state, host.querySelector('[data-slots]'));
        });
        bookingError.append(pickAgain);
      }
    };
    const showBookingResult = (appointment, changed, fresh = null) => {
      document.dispatchEvent(new Event('aplus:booking-changed'));
      if (!card.isConnected) return;
      const confirmed = appointmentStatus(appointment) === 'confirmed';
      const pending = appointmentStatus(appointment) === 'new';
      const result = host.querySelector('.book-success');
      const title = result.querySelector('h2');
      result.classList.toggle('is-confirmed', confirmed);
      result.querySelector('[data-result-icon]').innerHTML = confirmed ? window.AEstheticIconSet.appointments
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
      title.textContent = confirmed ? (changed ? 'Termin verschoben' : 'Termin bestätigt')
        : pending ? (changed ? 'Änderung eingegangen' : 'Terminanfrage eingegangen') : 'Terminstatus offen';
      result.querySelector('[data-result-description]').textContent = confirmed
        ? 'Dein Termin steht. Die Details findest du auch in deiner Terminübersicht.'
        : pending ? 'Die Bestätigung steht noch aus. Den aktuellen Status siehst du unter „Deine Termine“.'
          : 'Prüfe den aktuellen Status unter „Deine Termine“, bevor du erneut buchst.';
      result.querySelector('[data-success-summary]').innerHTML = host.querySelector('[data-book-summary]').innerHTML;
      state.bookingAttempt = null;
      state.changingAppointment = null;
      if (fresh) {
        state.data = fresh;
        paintAppointments();
      } else if (appointment.id) {
        applyAppointment(appointment);
      }
      showStep(host, 5);
      title.focus({ preventScroll: true });
      void (fresh ? reloadCancellations() : refreshAppointments().then(reloadCancellations));
    };
    bookingForm?.addEventListener('submit', async event => {
      event.preventDefault();
      if (!state.service || !state.staff || !state.startsAt || mutationInFlight) return;
      mutationInFlight = true;
      const button = event.currentTarget.querySelector('button[type="submit"]');
      const formData = new FormData(event.currentTarget);
      bookingError.hidden = true;
      bookingError.textContent = '';
      button.disabled = true;
      const changing = state.changingAppointment;
      button.textContent = changing ? 'Wird verschoben …' : 'Wird gebucht …';
      const appointment = {
        service_id: Number(state.service.id), service: state.service.name,
        staff_id: Number(state.staff.id), staff: state.staff.name, starts_at: state.startsAt,
      };
      let bookingSubmitted = false;
      try {
        if (changing) {
          bookingSubmitted = true;
          const result = await api('/booking/'+encodeURIComponent(changing.id)+'/change/', {
            method: 'POST',
            body: JSON.stringify({ action: 'reschedule', staff_id: appointment.staff_id, starts_at: appointment.starts_at }),
          });
          if (result.action !== 'reschedule' || !result.appointment) throw new Error('change_not_confirmed');
          showBookingResult(result.appointment, true);
          return;
        }
        const nextPhone = String(formData.get('phone') || '').trim();
        const oldPhone = String(state.profile?.profile?.phone || '').trim();
        if (nextPhone && nextPhone !== oldPhone) {
          await api('/profile/', { method: 'POST', body: JSON.stringify({ phone: nextPhone, marketing_consent: formData.get('marketing') === 'on' }) });
          if (state.profile?.profile) state.profile.profile.phone = nextPhone;
        }

        const identity = `${state.service.id}:${state.staff.id}:${state.startsAt}`;
        if (!state.bookingAttempt || state.bookingAttempt.identity !== identity) {
          const unique = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          state.bookingAttempt = { identity, key: `app-${unique}` };
        }
        bookingSubmitted = true;
        const result = await api('/booking/', {
          method: 'POST',
          headers: { 'Idempotency-Key': state.bookingAttempt.key },
          body: JSON.stringify({
            service_id: Number(state.service.id),
            staff_id: Number(state.staff.id),
            starts_at: state.startsAt,
            consent_acknowledged: true,
          }),
        });
        showBookingResult({ ...appointment, ...result, id: result.appointment_id }, false);
      } catch (error) {
        // A mobile connection can lose the HTTP response after Book committed
        // the appointment. Never tell the patient it failed without reconciling
        // their authenticated canonical booking history first.
        if (bookingSubmitted) {
          const fresh = await api('/booking/').catch(() => null);
          const exactBooking = (fresh?.appointments || []).find(item => (
            (!changing || String(item.id) === String(changing.id))
            && Number(item.service_id) === appointment.service_id
            && Number(item.staff_id) === appointment.staff_id
            && Date.parse(item.starts_at) === Date.parse(appointment.starts_at)
            && isUpcoming(item)
          ));
          if (exactBooking) {
            showBookingResult(exactBooking, Boolean(changing), fresh);
            return;
          }
        }
        const messages = {
          time_not_available: 'Diese Uhrzeit ist inzwischen vergeben. Bitte wähle eine andere.',
          identity_conflict: 'Deine Angaben stimmen nicht mit der vorhandenen Patientenakte überein. Bitte kontaktiere die Praxis, damit wir das sicher klären können.',
          authentication_required: 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.',
          identity_service_unavailable: 'Die Anmeldung konnte gerade nicht geprüft werden. Bitte versuche es gleich erneut.',
          booking_attempt_closed: 'Dieser Buchungsversuch ist abgeschlossen. Bitte wähle den Termin erneut.',
          staff_not_found: 'Dieser Behandler ist aktuell nicht verfügbar.',
          service_not_found: 'Diese Behandlung ist aktuell nicht verfügbar.',
          start_time_too_soon: 'Bitte wähle eine spätere Uhrzeit.',
        };
        const errorMessage = messages[error.message] || error.body?.message
          || (changing ? 'Die Änderung konnte nicht bestätigt werden. Bitte versuche es erneut oder kontaktiere die Praxis.'
            : 'Die Buchung konnte nicht bestätigt werden. Bitte versuche es erneut oder kontaktiere die Praxis.');
        showBookingError(errorMessage, error.message === 'time_not_available' || error.message === 'booking_attempt_closed');
        button.disabled = false;
        button.textContent = changing ? 'Termin verschieben' : 'Jetzt Termin buchen';
      } finally {
        mutationInFlight = false;
      }
    });

    host.querySelector('[data-result-appointments]').addEventListener('click', () => {
      resetBooking();
      card.querySelector('.book-my-appointments').scrollIntoView({ block: 'start' });
    });

    let restoring;
    const savedDraft=card.aplusRestoreBooking;
    card.aplusBookingDraft=()=>restoring||(state.changingAppointment?null:({
      step:Number(host.querySelector('.book-step.is-active')?.dataset.bookStep)||1,
      filter:filters?.querySelector('.is-active[data-service-filter]')?.dataset.serviceFilter,
      serviceId:state.service?.id,staffId:state.staff?.id,
      day:state.availability[state.dayIndex]?.date,startsAt:state.startsAt,
      expandedAppointment:state.expandedAppointment,attempt:state.bookingAttempt,
      fields:[...bookingForm.querySelectorAll('input[name]')].map(input=>[input.name,input.type==='checkbox'?input.checked:input.value]),
    }));
    card.aplusRestoreBooking=async draft=>{
      restoring=draft;
      try{
        if(draft.filter)applyServiceFilter([...filters.querySelectorAll('[data-service-filter]')].find(button=>button.dataset.serviceFilter===draft.filter));
        if(draft.expandedAppointment){state.expandedAppointment=draft.expandedAppointment;paintAppointments();}
        for(const [name,value] of draft.fields||[]){
          const input=bookingForm.elements.namedItem(name);
          if(!input)continue;
          if(input.type==='checkbox')input.checked=value===true;
          else if(typeof value==='string')input.value=value;
        }
        if(draft.step<2 || draft.step>4 || !chooseStaff(state.data.services.find(item=>Number(item.id)===Number(draft.serviceId)),null,false))return;
        if(draft.step<3 || !await selectStaff(draft.staffId,false) || !card.isConnected)return;
        const day=state.availability.findIndex(row=>row.date===draft.day);
        const slots=host.querySelector('[data-slots]');
        if(day<0)return;
        selectDay(state,slots,day,false);
        if(draft.step!==4 || !state.availability[day].slots.includes(draft.startsAt))return;
        state.startsAt=draft.startsAt;
        state.slotLabel=timeLabel(state.startsAt);
        state.dateLabel=formatDay(state.availability[day].date).full;
        const identity=`${state.service.id}:${state.staff.id}:${state.startsAt}`;
        if(draft.attempt?.identity===identity)state.bookingAttempt=draft.attempt;
        renderSummary(state,host);
        showStep(host,4,false);
      }finally{
        restoring=null;
        host.dispatchEvent(new Event('aplus-booking-navigation',{bubbles:true}));
      }
    };
    if(savedDraft)await card.aplusRestoreBooking(savedDraft);
  }

  function run() {
    const form = document.getElementById('booking-form');
    if (form && !form.dataset.bookExact) mount(form);
  }

  const observer = new MutationObserver(run);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('DOMContentLoaded', run);
  window.addEventListener('pagehide', () => {
    document.querySelector('[data-appointment-status]')?.replaceChildren();
  });
  setTimeout(run, 0);
})();
