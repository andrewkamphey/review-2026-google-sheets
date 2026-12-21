/**
 * Review 2026, a free Big Year tool by BetterSheets.co (bettersheets.co/bigyear)
 * Questions or errors: reply to any of my emails, or andrew@bettersheets.co
 *
 * READ ONLY. It never adds, changes, sends, deletes or archives anything in your Calendar or Gmail.
 * It only writes into THIS spreadsheet.
 *
 * What each permission is for (see appsscript.json):
 *  - calendar.readonly         -> event times, titles, colours and guest lists, to add up your hours.
 *  - gmail.readonly            -> only for the inbox button. Google has no narrower permission that can search by date.
 *                                 Every Gmail call here asks for IDs, or the From/To/Cc lines with format 'metadata'.
 *                                 It never opens what an email says.
 *  - spreadsheets.currentonly  -> write your results into this spreadsheet, and only this one.
 *  - script.container.ui       -> the menu and the little pop-up messages.
 * There is no UrlFetchApp in here. Nothing leaves your Google account.
 */

const REVIEW_YEAR = 2026;
const CAL_TAB = `My ${REVIEW_YEAR} Calendar`;
const INBOX_TAB = `My ${REVIEW_YEAR} Inbox`;
const BUDGET_MS = 5 * 60 * 1000; // Apps Script stops at 6 minutes. Stop reading well before that.
const TOP = 10;
const GMAIL_SAMPLE_PER_MONTH = 25; // emails per month per direction, for "who" (From/To lines only)
const GMAIL_COUNT_PAGES = 6;       // count up to 3,000 a month exactly, then trust Gmail's estimate
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const THEME = {
  ink: '#0f172a', muted: '#64748b', accent: '#46bec6', accentDark: '#1f8f97', soft: '#eefafb', line: '#e2e8f0',
  white: '#ffffff', gmail: '#d93025', gmailSoft: '#fdf0ef', title: 'Comfortaa', text: 'Quicksand', number: 'Comfortaa',
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu(`🗓️ Review ${REVIEW_YEAR}`)
    .addItem(`1️⃣ Where did my ${REVIEW_YEAR} go? (Calendar)`, 'reviewCalendar')
    .addItem(`2️⃣ Add my ${REVIEW_YEAR} inbox (Gmail)`, 'reviewInbox')
    .addSeparator()
    .addItem('🔒 What does this read?', 'showPrivacy')
    .addItem('🧹 Start over', 'startOver')
    .addToUi();
}

// ---------- 🗓️ Calendar ----------
function reviewCalendar() {
  const started = Date.now();
  const ss = SpreadsheetApp.getActive();
  const tz = tz_();
  ss.toast(`Reading your ${REVIEW_YEAR} calendar. Read only, nothing gets changed.`, `🗓️ Review ${REVIEW_YEAR}`, 10);

  const from = localDate_(`${REVIEW_YEAR}-01-01`, tz);
  const until = new Date(Math.min(localDate_(`${REVIEW_YEAR + 1}-01-01`, tz).getTime(), Date.now()));
  const events = [];
  let partial = false;
  const calendars = myCalendars_();
  calendars.forEach(cal => {
    let pageToken;
    do {
      if (Date.now() - started > BUDGET_MS * 0.7) { partial = true; return; }
      const res = Calendar.Events.list(cal.id, {
        timeMin: from.toISOString(), timeMax: until.toISOString(), singleEvents: true, maxResults: 2500, pageToken,
        fields: 'nextPageToken,items(id,iCalUID,summary,description,status,eventType,colorId,recurringEventId,start,end,' +
          'organizer(email,displayName,self),creator(self),attendees(email,displayName,self,resource,responseStatus))',
      });
      (res.items || []).forEach(e => { e._calendar = cal.name; events.push(e); });
      pageToken = res.nextPageToken;
    } while (pageToken);
  });

  const c = crunchCalendar(events, d => parts_(d, tz));
  const h = n => n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
  const meetingHours = c.mine.hours + c.others.hours;
  const pctOthers = meetingHours ? Math.round(c.others.hours / meetingHours * 100) : 0;
  const topOrganizer = topOf(c.organizers, 1)[0];
  const daysSoFar = Math.round((until - from) / 86400000);
  const weekendDaysSoFar = countWeekendDays_(from, until, tz);
  const list = (map, unit) => topOf(map, TOP).map((v, i) => [`${i + 1}. ${v.name}`, h(v.hours), `${v.count} ${unit}${v.count === 1 ? '' : 's'}`]);
  const bars = (map) => {
    const rows = topOf(map, 12);
    const max = rows.length ? rows[0].hours : 0;
    return rows.map(v => [v.name, h(v.hours), `${v.count} event${v.count === 1 ? '' : 's'}`, { bar: v.hours, max }]);
  };
  const maxMonth = Math.max(...c.months);

  const sections = [
    { heading: 'Your year, day by day', note: 'One square per day. The darker it is, the more hours you had booked.', heat: heatGrid_(c.dayHours, until, tz), rows: [] },
    { heading: 'Your week, hour by hour', note: 'Every hour of the week, added up over the year. The darker it is, the more often it was booked.', heat: weekGrid_(c.weekHours), rows: [] },
    { heading: 'Your year in hours', rows: [
      ['Hours on your calendar', h(c.timedHours), `${c.events.toLocaleString()} timed events so far this year. Declined and cancelled ones don't count.`],
      ['Meetings other people booked', h(c.others.hours), `${c.others.count} meetings you were invited to${c.bookingPage.count ? `, or someone picked a time on your booking page (${c.bookingPage.count})` : ''}`],
      ['Meetings you booked', h(c.mine.hours), `${c.mine.count} meetings where you sent the invite`],
      ['Time just for you', h(c.solo.hours), `${c.solo.count} events with no other guests`],
      ...(c.focus.hours ? [['Focus time', h(c.focus.hours), `${c.focus.count} focus blocks`]] : []),
      ...(c.copied.hours ? [['On shared calendars, no guest list', h(c.copied.hours), `${c.copied.count} event${c.copied.count === 1 ? '' : 's'} someone else put on a calendar you see`]] : []),
      ['Days with something booked', c.days.size, `out of ${daysSoFar} days so far`],
      ['Weekday evenings booked', c.evenings.size, 'Something starting at 6pm or later, Monday to Friday'],
      ['Weekend days booked', c.weekendDays.size, `out of ${weekendDaysSoFar} weekend days so far`],
    ] },
    { heading: 'Who booked your time', note: 'Hours in meetings each person invited you to', rows: list(c.organizers, 'meeting') },
    { heading: 'Who you spent it with', note: 'Hours in meetings together, whoever booked them', rows: list(c.people, 'meeting') },
    { heading: 'Your biggest time sinks', note: 'Events with the same name, added up', rows: topOf(c.titles, TOP).map((v, i) => [`${i + 1}. ${v.name}`, h(v.hours), `${v.count}×`]) },
    { heading: 'Repeating or one-off', rows: [
      ['Repeating events', h(c.recurring.hours), `${c.recurring.count} times`],
      ['One-off events', h(c.oneOff.hours), `${c.oneOff.count} events`],
    ] },
    ...(c.calendars.size > 1 ? [{ heading: 'Hours by calendar', rows: bars(c.calendars) }] : []),
    ...(c.colours.size > 1 ? [{ heading: 'Hours by colour', note: 'If you colour-code your events, here is what each colour added up to', rows: bars(c.colours) }] : []),
    { heading: 'Month by month', rows: [
      ...c.months.map((v, i) => [MONTHS[i], h(v), '', { bar: v, max: maxMonth }]),
      ['Busiest month', MONTHS[peak(c.months)], ''],
      ['Busiest weekday', DAYS[peak(c.weekdays)], ''],
      ['Most common start time', hour_(peak(c.hours)), `In your calendar's time zone (${tz})`],
    ] },
    { heading: 'Extras', rows: [
      ...(c.longest ? [['Longest event', h(c.longest.hours), `hours · ${c.longest.title}, ${c.longest.ymd}`]] : []),
      ...(c.biggest ? [['Biggest meeting', c.biggest.people, `people · ${c.biggest.title}, ${c.biggest.ymd}`]] : []),
      ['Big meetings (8+ people)', c.big.count, `${h(c.big.hours)} hours`],
      ['Invites you declined', c.declined, 'Not counted in any hours above'],
      ['Invites you never answered', c.neverAnswered, 'Still counted, they sat on your calendar'],
      ['All-day events', c.allDay, 'Not counted in hours'],
      ...(c.outOfOffice ? [['Out of office', c.outOfOffice, '']] : []),
    ] },
  ];
  if (partial) sections.push({ heading: 'Note', rows: [['Not everything', '', 'You have a very full calendar, so this stopped reading early. Run it again for the rest.']] });

  writeReport_(freshTab_(ss, CAL_TAB), {
    title: `🗓️ Where did my ${REVIEW_YEAR} go?`,
    subtitle: `${calendars.length} calendar${calendars.length === 1 ? '' : 's'} · Jan 1 to ${Utilities.formatDate(until, tz, 'MMM d')}`,
    hero: [h(c.others.hours), 'hours in meetings other people booked for you',
      meetingHours ? `That's ${pctOthers}% of your meeting time.${topOrganizer ? ` ${topOrganizer.name} booked the most: ${h(topOrganizer.hours)} hours.` : ''}` : 'No meetings with other people this year.'],
    sections, colour: THEME.accent, soft: THEME.soft,
  });
  ss.toast(`Done in ${Math.round((Date.now() - started) / 1000)}s. See the "${CAL_TAB}" tab.`, `🗓️ Review ${REVIEW_YEAR}`, 15);
}

// Calendars you own (your main one plus any you made) that are ticked in Google Calendar on the web.
// Unticked ones are skipped, and so are holidays, birthdays and other people's calendars. Your main calendar always counts.
function myCalendars_() {
  const res = Calendar.CalendarList.list({ minAccessRole: 'owner', fields: 'items(id,summary,summaryOverride,primary,selected)' });
  const cals = (res.items || []).filter(c => c.selected || c.primary)
    .map(c => ({ id: c.id, name: c.summaryOverride || c.summary || c.id, primary: !!c.primary }));
  return cals.length ? cals.sort((a, b) => b.primary - a.primary) : [{ id: 'primary', name: 'Calendar', primary: true }];
}

// ---------- ✉️ Gmail ----------
function reviewInbox() {
  const started = Date.now();
  const ss = SpreadsheetApp.getActive();
  const tz = tz_();
  ss.toast(`Counting your ${REVIEW_YEAR} emails. Only dates and From/To lines, never what they say.`, `✉️ Review ${REVIEW_YEAR}`, 10);
  const myEmail = String(Gmail.Users.getProfile('me').emailAddress || '').toLowerCase();
  const now = new Date();
  let estimated = false;

  // Count one search, page by page (IDs only). Returns { n, ids } where ids is the first page, for sampling.
  const count = q => {
    let n = 0, pages = 0, estimate = 0, pageToken, ids = [];
    do {
      const res = gmailCall_(() => Gmail.Users.Messages.list('me', { q, maxResults: 500, pageToken, fields: 'nextPageToken,resultSizeEstimate,messages(id)' }));
      const got = (res.messages || []).map(m => m.id);
      if (!pages) ids = got;
      n += got.length;
      estimate = Math.max(estimate, res.resultSizeEstimate || 0);
      pageToken = res.nextPageToken;
      pages++;
      if (pageToken && (pages >= GMAIL_COUNT_PAGES || Date.now() - started > BUDGET_MS * 0.4)) { estimated = true; return { n: Math.max(n, estimate), ids }; }
    } while (pageToken);
    return { n, ids };
  };
  const pickSpread = (ids, k) => ids.length <= k ? ids : Array.from({ length: k }, (_, i) => ids[Math.floor(i * ids.length / k)]);

  const received = Array(12).fill(0), sent = Array(12).fill(0);
  const sentIds = [], peopleIds = [];
  for (let m = 0; m < 12; m++) {
    const a = localDate_(`${REVIEW_YEAR}-${String(m + 1).padStart(2, '0')}-01`, tz);
    if (a > now) break;
    const b = m === 11 ? localDate_(`${REVIEW_YEAR + 1}-01-01`, tz) : localDate_(`${REVIEW_YEAR}-${String(m + 2).padStart(2, '0')}-01`, tz);
    const when = `after:${Math.floor(a / 1000)} before:${Math.floor(b / 1000)}`;
    received[m] = count(`-in:sent -in:chats -in:drafts ${when}`).n;
    const s = count(`in:sent ${when}`);
    sent[m] = s.n;
    sentIds.push(...pickSpread(s.ids, GMAIL_SAMPLE_PER_MONTH));
    const people = gmailCall_(() => Gmail.Users.Messages.list('me', {
      q: `-in:sent -in:chats -category:promotions -category:social -category:updates -category:forums ${when}`, maxResults: 200, fields: 'messages(id)',
    }));
    peopleIds.push(...pickSpread((people.messages || []).map(x => x.id), GMAIL_SAMPLE_PER_MONTH));
    ss.toast(`${MONTHS[m]} counted…`, `✉️ Review ${REVIEW_YEAR}`, 5);
  }
  const yearWhen = `after:${Math.floor(localDate_(`${REVIEW_YEAR}-01-01`, tz) / 1000)} before:${Math.floor(localDate_(`${REVIEW_YEAR + 1}-01-01`, tz) / 1000)}`;
  const unread = count(`is:unread -in:sent ${yearWhen}`).n;
  const promotions = count(`category:promotions ${yearWhen}`).n;

  ss.toast('Now finding your people…', `✉️ Review ${REVIEW_YEAR}`, 8);
  const headers = (ids, names) => {
    const out = [];
    for (const id of ids) {
      if (Date.now() - started > BUDGET_MS) { estimated = true; break; }
      try {
        const msg = gmailCall_(() => Gmail.Users.Messages.get('me', id, { format: 'metadata', metadataHeaders: names, fields: 'payload/headers' }));
        out.push(((msg.payload && msg.payload.headers) || []).map(x => x.value).join(', '));
      } catch (e) { /* skip one bad message */ }
    }
    return out;
  };
  const wroteTo = tallyPeople(headers(sentIds, ['To', 'Cc']), myEmail);
  const heardFrom = tallyPeople(headers(peopleIds, ['From']), myEmail);

  const totalIn = received.reduce((a, b) => a + b, 0);
  const totalOut = sent.reduce((a, b) => a + b, 0);
  const days = Math.max(1, Math.round((Math.min(now, localDate_(`${REVIEW_YEAR + 1}-01-01`, tz)) - localDate_(`${REVIEW_YEAR}-01-01`, tz)) / 86400000));
  const maxIn = Math.max(...received);
  const who = (map, n) => topOf(map, TOP).map((v, i) => [`${i + 1}. ${v.name}`, v.count, `in ${n} emails spread over the year`]);

  writeReport_(freshTab_(ss, INBOX_TAB), {
    title: `✉️ My ${REVIEW_YEAR} inbox`,
    subtitle: `${myEmail} · Jan 1 to ${Utilities.formatDate(now, tz, 'MMM d')}`,
    hero: [totalIn, 'emails landed in your inbox',
      `You sent ${totalOut.toLocaleString()}. ${totalIn ? Math.round(promotions / totalIn * 100) : 0}% of what came in was promotions.`],
    sections: [
      { heading: 'The year in email', rows: [
        ['Emails received', totalIn, `About ${Math.round(totalIn / days)} a day`],
        ['Emails sent', totalOut, `About ${(totalOut / days).toFixed(1)} a day`],
        ['Promotions', promotions, 'Newsletters, deals and other marketing'],
        ['Still unread', unread, `From ${REVIEW_YEAR}, still waiting`],
      ] },
      { heading: 'Who wrote to you most', note: 'People only: promotions, social, updates and no-reply senders left out', rows: who(heardFrom, peopleIds.length) },
      { heading: 'Who you wrote to most', rows: who(wroteTo, sentIds.length) },
      { heading: 'Month by month', note: 'Emails received, and how many you sent', rows: [
        ...received.map((v, i) => [MONTHS[i], v, `${sent[i].toLocaleString()} sent`, { bar: v, max: maxIn }]),
        ['Busiest month in', MONTHS[peak(received)], ''],
        ['Busiest month out', MONTHS[peak(sent)], ''],
      ] },
      ...(estimated ? [{ heading: 'Note', rows: [['Big inbox', '', 'You get a lot of email, so some counts are Gmail\'s own estimate, not an exact count.']] }] : []),
    ],
    colour: THEME.gmail, soft: THEME.gmailSoft,
  });
  ss.toast(`Done in ${Math.round((Date.now() - started) / 1000)}s. See the "${INBOX_TAB}" tab.`, `✉️ Review ${REVIEW_YEAR}`, 15);
}

// Gmail limits searches per minute. Wait and retry instead of failing.
function gmailCall_(fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return fn();
    } catch (e) {
      if (attempt >= 3 || !/quota|rate limit|429/i.test(String(e.message))) throw e;
      SpreadsheetApp.getActive().toast('Gmail asked us to slow down. Waiting a few seconds…', `✉️ Review ${REVIEW_YEAR}`, 10);
      Utilities.sleep(15000 * (attempt + 1));
    }
  }
}

// ---------- 🖌️ Writing the results ----------
// Layout: gutter | number | gap | label (note underneath) | bar | gutter
// Rows are [label, value, note, {bar, max}?]. Text values (like "March") sit in the label line instead.
// The text area is 31 narrow columns, one per day of the month, so the year heatmap lines up with everything else.
const COL = { gutter: 1, num: 2, gap: 3, text: 4, days: 31, cell: 18, vizCols: 11 };
COL.gridEnd = COL.text + COL.days - 1;
COL.viz = COL.gridEnd - COL.vizCols + 1;
COL.end = COL.gridEnd + 1;
const HEAT = { empty: '#eef2f6', none: '#ffffff' };
function writeReport_(sh, r) {
  const W = COL.end;
  const lines = []; // { kind, num, text, note, viz }
  lines.push({ kind: 'pad' });
  lines.push({ kind: 'title', text: r.title });
  lines.push({ kind: 'subtitle', text: r.subtitle });
  lines.push({ kind: 'pad' });
  lines.push({ kind: 'cardTop' });
  lines.push({ kind: 'heroNumber', num: Number(r.hero[0]).toLocaleString('en-US') }); // text, so a big number spills across instead of showing ###
  lines.push({ kind: 'heroLabel', text: r.hero[1] });
  lines.push({ kind: 'heroNote', text: r.hero[2] });
  lines.push({ kind: 'cardBottom' });
  r.sections.forEach(s => {
    if (!s.rows.length && !s.heat) return;
    lines.push({ kind: 'gap' });
    lines.push({ kind: 'heading', text: s.heading });
    if (s.note) lines.push({ kind: 'headingNote', text: s.note });
    lines.push({ kind: 'space' });
    if (s.heat) {
      lines.push({ kind: 'heatHead', head: s.heat.head });
      s.heat.rows.forEach(h => lines.push({ kind: 'heat', month: h.label, colours: h.colours }));
    }
    s.rows.forEach(([label, value, note, viz]) => {
      const isText = typeof value === 'string';
      lines.push({ kind: 'row', num: isText ? '' : value, text: label, value: isText ? value : '', note: note || '', viz });
    });
  });
  lines.push({ kind: 'gap' });
  lines.push({ kind: 'footer', text: `Made with Review ${REVIEW_YEAR}, a free Big Year tool from BetterSheets.co · Read only: nothing in your account was changed.` });
  lines.push({ kind: 'pad' });

  const n = lines.length;
  if (sh.getMaxRows() > n) sh.deleteRows(n + 1, sh.getMaxRows() - n);
  if (sh.getMaxColumns() > W) sh.deleteColumns(W + 1, sh.getMaxColumns() - W);
  const all = sh.getRange(1, 1, n, W);
  const values = lines.map(l => {
    const row = Array(W).fill('');
    if (l.num !== undefined && l.num !== '') row[COL.num - 1] = l.num;
    if (l.text) row[l.kind === 'title' || l.kind === 'subtitle' || l.kind === 'footer' || l.kind.startsWith('hero') ? COL.num - 1 : COL.text - 1] = l.text;
    if (l.kind === 'heading' || l.kind === 'headingNote') { row[COL.text - 1] = ''; row[COL.num - 1] = l.text; }
    if (l.kind === 'heat') row[COL.num - 1] = l.month;
    if (l.kind === 'heatHead') l.head.forEach((t, d) => { row[COL.text + d - 1] = t; });
    return row;
  });
  // Text stays text: without this, Sheets turns "5am" into a time and "March" into a date.
  all.setNumberFormats(values.map(row => row.map(v => typeof v === 'string' ? '@' : '[>=1000]#,##0;General')));
  all.setValues(values);
  sh.setHiddenGridlines(true);
  all.setFontFamily(THEME.text).setFontSize(11).setFontColor(THEME.ink).setVerticalAlignment('middle')
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.OVERFLOW).setBackground(THEME.white);
  sh.getRange(1, COL.num, n, 1).setFontFamily(THEME.number).setFontSize(12).setFontWeight('bold').setHorizontalAlignment('right').setFontColor(r.colour);

  // Label on top, note underneath in grey: one cell, so the number sits right next to the words.
  const rich = lines.map(l => {
    if (l.kind !== 'row') return [SpreadsheetApp.newRichTextValue().setText(String(values[lines.indexOf(l)][COL.text - 1] || '')).build()];
    const head = l.value ? `${l.text}  ${l.value}` : l.text;
    const text = l.note ? `${head}\n${l.note}` : head;
    const b = SpreadsheetApp.newRichTextValue().setText(text)
      .setTextStyle(0, l.text.length, SpreadsheetApp.newTextStyle().setFontSize(11).setForegroundColor(THEME.ink).build());
    if (l.value) b.setTextStyle(l.text.length + 2, head.length, SpreadsheetApp.newTextStyle().setBold(true).setForegroundColor(r.colour).setFontFamily(THEME.number).build());
    if (l.note) b.setTextStyle(head.length + 1, text.length, SpreadsheetApp.newTextStyle().setFontSize(9).setForegroundColor(THEME.muted).build());
    return [b.build()];
  });
  sh.getRange(1, COL.text, n, 1).setRichTextValues(rich);

  // Bars: a coloured in-cell bar chart, scaled to the biggest value in the section.
  const formulas = lines.map(l => [l.viz && l.viz.max ? `=SPARKLINE({${l.viz.bar},${Math.max(0, l.viz.max - l.viz.bar)}},{"charttype","bar";"color1","${r.colour}";"color2","${r.soft}"})` : '']);
  sh.getRange(1, COL.viz, n, 1).setNumberFormat('General').setFormulas(formulas);
  lines.forEach((l, i) => { if (l.viz) sh.getRange(i + 1, COL.viz, 1, COL.vizCols).merge(); });

  // Heatmap: 12 months x 31 days of coloured squares, white borders make the gaps.
  lines.forEach((l, i) => {
    if (l.kind !== 'heat' || (lines[i - 1] && lines[i - 1].kind === 'heat')) return; // first row of each block
    let j = i;
    while (lines[j + 1] && lines[j + 1].kind === 'heat') j++;
    const block = lines.slice(i, j + 1);
    sh.getRange(i + 1, COL.text, block.length, COL.days).setBackgrounds(block.map(b => b.colours))
      .setBorder(true, true, true, true, true, true, THEME.white, SpreadsheetApp.BorderStyle.SOLID_THICK);
  });

  const heights = [];
  const card = (row) => sh.getRange(row, COL.num, 1, COL.gridEnd - COL.num + 1);
  lines.forEach((l, i) => {
    const row = i + 1;
    const wide = sh.getRange(row, COL.num, 1, COL.gridEnd - COL.num + 1);
    let hgt = 30;
    switch (l.kind) {
      case 'pad': hgt = 16; break;
      case 'title':
        sh.getRange(row, 1, 1, W).setBackground(r.colour);
        wide.setFontFamily(THEME.title).setFontSize(20).setFontWeight('bold').setFontColor(THEME.white).setHorizontalAlignment('left');
        hgt = 56; break;
      case 'subtitle':
        sh.getRange(row, 1, 1, W).setBackground(r.colour);
        wide.setFontFamily(THEME.text).setFontSize(10).setFontWeight('normal').setFontColor(THEME.white).setHorizontalAlignment('left').setVerticalAlignment('top');
        hgt = 30; break;
      case 'cardTop': case 'cardBottom': card(row).setBackground(r.soft); hgt = 14; break;
      case 'heroNumber':
        card(row).setBackground(r.soft);
        sh.getRange(row, COL.num).setFontSize(34).setHorizontalAlignment('left');
        hgt = 56; break;
      case 'heroLabel':
        card(row).setBackground(r.soft);
        sh.getRange(row, COL.num).setFontFamily(THEME.title).setFontSize(13).setFontColor(THEME.ink).setHorizontalAlignment('left');
        hgt = 26; break;
      case 'heroNote':
        card(row).setBackground(r.soft);
        sh.getRange(row, COL.num).setFontFamily(THEME.text).setFontSize(10).setFontWeight('normal').setFontColor(THEME.muted).setHorizontalAlignment('left');
        hgt = 26; break;
      case 'gap': hgt = 30; break;
      case 'space': hgt = 8; break;
      case 'heading':
        sh.getRange(row, COL.num).setFontFamily(THEME.title).setFontSize(14).setFontColor(THEME.ink).setHorizontalAlignment('left');
        wide.setBorder(null, null, true, null, null, null, r.colour, SpreadsheetApp.BorderStyle.SOLID);
        hgt = 34; break;
      case 'headingNote':
        sh.getRange(row, COL.num).setFontFamily(THEME.text).setFontSize(9).setFontWeight('normal').setFontColor(THEME.muted).setHorizontalAlignment('left');
        hgt = 24; break;
      case 'row':
        wide.setBorder(null, null, true, null, null, null, THEME.line, SpreadsheetApp.BorderStyle.SOLID);
        if (l.viz) sh.getRange(row, COL.viz, 1, COL.vizCols).setBorder(true, null, null, null, null, null, THEME.white, SpreadsheetApp.BorderStyle.SOLID_THICK);
        hgt = l.note ? 44 : 32; break;
      case 'heatHead':
        sh.getRange(row, COL.text, 1, COL.days).setFontSize(8).setFontColor(THEME.muted).setHorizontalAlignment('center');
        hgt = 18; break;
      case 'heat':
        sh.getRange(row, COL.num).setFontFamily(THEME.text).setFontSize(9).setFontWeight('normal').setFontColor(THEME.muted);
        hgt = COL.cell + 2; break;
      case 'footer':
        sh.getRange(row, COL.num).setFontFamily(THEME.text).setFontSize(9).setFontWeight('normal').setFontColor(THEME.muted).setHorizontalAlignment('left');
        break;
    }
    heights.push(hgt);
  });
  // Group equal heights into runs so it's a handful of calls, not one per row.
  for (let i = 0; i < heights.length;) {
    let j = i;
    while (j + 1 < heights.length && heights[j + 1] === heights[i]) j++;
    sh.setRowHeights(i + 1, j - i + 1, heights[i]);
    i = j + 1;
  }
  sh.setColumnWidth(COL.gutter, 40).setColumnWidth(COL.num, 84).setColumnWidth(COL.gap, 18)
    .setColumnWidths(COL.text, COL.days, COL.cell + 2).setColumnWidth(COL.end, 40);
  sh.setTabColor(r.colour);
  sh.activate();
}

// Heatmap shades are set by your own data (quartiles of the busy squares), so a light calendar still shows a pattern.
const HEAT_SHADES = ['#c9eef1', '#8fd9de', '#46bec6', '#1f8f97'];
function shader_(values) {
  const busy = values.filter(v => v > 0).sort((x, y) => x - y);
  const q = f => busy.length ? busy[Math.min(busy.length - 1, Math.floor(busy.length * f))] : 0;
  const cuts = [q(0.25), q(0.5), q(0.75)];
  return v => !v ? HEAT.empty : HEAT_SHADES[v <= cuts[0] ? 0 : v <= cuts[1] ? 1 : v <= cuts[2] ? 2 : 3];
}
const pad31_ = arr => arr.concat(Array(COL.days - arr.length).fill(HEAT.none));

// 12 months x 31 days.
function heatGrid_(dayHours, until, tz) {
  const shade = shader_(Object.values(dayHours));
  const today = Utilities.formatDate(until, tz, 'yyyy-MM-dd');
  return {
    head: Array.from({ length: COL.days }, (_, d) => d === 0 || (d + 1) % 5 === 0 ? String(d + 1) : ''),
    rows: MONTHS.map((name, m) => ({ label: name.slice(0, 3), colours: Array.from({ length: COL.days }, (_, d) => {
      if (new Date(REVIEW_YEAR, m, d + 1).getMonth() !== m) return HEAT.none; // Feb 30 and friends
      const ymd = `${REVIEW_YEAR}-${String(m + 1).padStart(2, '0')}-${String(d + 1).padStart(2, '0')}`;
      return ymd > today ? HEAT.none : shade(dayHours[ymd] || 0);
    }) })),
  };
}

// 7 weekdays x 24 hours.
function weekGrid_(weekHours) {
  const shade = shader_([].concat(...weekHours));
  return {
    head: pad31_(Array.from({ length: 24 }, (_, h) => h % 6 === 0 ? hour_(h).replace('m', '') : '')).map(v => v === HEAT.none ? '' : v),
    rows: weekHours.map((row, d) => ({ label: DAYS[d].slice(0, 3), colours: pad31_(row.map(shade)) })),
  };
}

function freshTab_(ss, name) {
  for (let attempt = 1; ; attempt++) {
    try {
      const old = ss.getSheetByName(name);
      if (old) ss.deleteSheet(old); // a fresh tab also clears old merges and formats
      return ss.insertSheet(name, ss.getSheets().length);
    } catch (e) {
      if (attempt === 4) throw new Error(`${e.message}. Reload the page and run it again.`);
      SpreadsheetApp.flush();
      Utilities.sleep(1500 * attempt);
    }
  }
}

function showPrivacy() {
  SpreadsheetApp.getUi().alert('🔒 What does this read?',
    `Read only. Nothing in your Calendar or Gmail is added, changed, sent or deleted.\n\n` +
    `Calendar: the times, titles, colours and guest lists of your ${REVIEW_YEAR} events, on calendars you own that are ticked in Google Calendar on the web. Untick a calendar there to leave it out.\n\n` +
    `Gmail (only if you click the inbox button): how many emails each month, and the From, To and Cc lines of a sample. ` +
    `Never what an email says. Google's consent screen says "read your email" because it has no narrower option that can search by date.\n\n` +
    `Everything stays in this spreadsheet. The code is in Extensions → Apps Script if you want to read it.`,
    SpreadsheetApp.getUi().ButtonSet.OK);
}

function startOver() {
  const ss = SpreadsheetApp.getActive();
  [CAL_TAB, INBOX_TAB].forEach(name => { const sh = ss.getSheetByName(name); if (sh) ss.deleteSheet(sh); });
  ss.getSheets()[0].activate();
  ss.toast('Results cleared. Your Calendar and Gmail were never touched.', '🧹 Start over', 8);
}

// ---------- 🕐 Dates in your time zone ----------
let userTz;
function tz_() {
  if (userTz) return userTz;
  try { userTz = Calendar.Calendars.get('primary').timeZone; } catch (e) { /* no calendar access */ }
  return (userTz = userTz || SpreadsheetApp.getActive().getSpreadsheetTimeZone());
}
function localDate_(ymd, tz) { return Utilities.parseDate(`${ymd} 00:00:00`, tz, 'yyyy-MM-dd HH:mm:ss'); }
function parts_(d, tz) {
  const s = Utilities.formatDate(d, tz, 'yyyy-MM-dd|M|u|H').split('|');
  return { ymd: s[0], month: Number(s[1]) - 1, weekday: Number(s[2]) - 1, hour: Number(s[3]) };
}
function countWeekendDays_(from, until, tz) {
  let n = 0;
  for (let t = from.getTime() + 12 * 3600000; t < until.getTime(); t += 86400000) {
    if (Number(Utilities.formatDate(new Date(t), tz, 'u')) >= 6) n++;
  }
  return n;
}
function hour_(h) { return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`; }
