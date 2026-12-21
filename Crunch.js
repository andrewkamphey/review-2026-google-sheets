// Pure number crunching for Review 2026. No Google calls in this file, so `node test.js` can check it.
// Code.js fetches the events and emails, then hands them here.

// Google Calendar's 11 event colours, by colorId.
const EVENT_COLOURS = {
  1: 'Lavender', 2: 'Sage', 3: 'Grape', 4: 'Flamingo', 5: 'Banana', 6: 'Tangerine',
  7: 'Peacock', 8: 'Graphite', 9: 'Blueberry', 10: 'Basil', 11: 'Tomato',
};
const BIG_MEETING = 8; // 8+ people counts as a big meeting

function bump(map, key, name, hours) {
  const v = map.get(key) || { name, hours: 0, count: 0 };
  v.hours += hours;
  v.count++;
  if (!v.name && name) v.name = name;
  map.set(key, v);
}

// events: Calendar API v3 items, each with an extra `_calendar` (the calendar's name).
// parts(date) -> { ymd: 'yyyy-MM-dd', month: 0-11, weekday: 0 (Mon) - 6 (Sun), hour: 0-23 }
function crunchCalendar(events, parts) {
  const c = {
    events: 0, timedHours: 0, allDay: 0, declined: 0, cancelled: 0,
    mine: { hours: 0, count: 0 },       // meetings I booked
    others: { hours: 0, count: 0 },     // meetings someone else booked  <- the headline
    bookingPage: { hours: 0, count: 0 }, // part of `others`: booked through your booking page
    solo: { hours: 0, count: 0 },       // just me, no guests
    copied: { hours: 0, count: 0 },     // on a calendar I see, booked by someone else, no guest list
    focus: { hours: 0, count: 0 },
    outOfOffice: 0, neverAnswered: 0, tentative: 0,
    recurring: { hours: 0, count: 0 }, oneOff: { hours: 0, count: 0 },
    big: { hours: 0, count: 0 },
    organizers: new Map(), people: new Map(), calendars: new Map(), colours: new Map(), titles: new Map(),
    months: Array(12).fill(0), weekdays: Array(7).fill(0), hours: Array(24).fill(0),
    dayHours: {}, weekHours: Array.from({ length: 7 }, () => Array(24).fill(0)), days: new Set(), evenings: new Set(), weekendDays: new Set(),
    longest: null, biggest: null,
  };
  const seen = new Set();

  events.forEach(e => {
    if (e.status === 'cancelled') { c.cancelled++; return; }
    if (e.eventType === 'birthday' || e.eventType === 'workingLocation' || e.eventType === 'fromGmail') return;
    // The same meeting can show up on two of your calendars. Count it once.
    const key = `${e.iCalUID || e.id}|${(e.start && (e.start.dateTime || e.start.date)) || ''}`;
    if (seen.has(key)) return;
    seen.add(key);

    const me = (e.attendees || []).find(a => a.self);
    if (me && me.responseStatus === 'declined') { c.declined++; return; }
    if (e.eventType === 'outOfOffice') { c.outOfOffice++; return; }
    if (!e.start || !e.start.dateTime) { c.allDay++; return; }

    const start = new Date(e.start.dateTime);
    const hours = (new Date(e.end.dateTime) - start) / 3600000;
    if (!(hours > 0) || hours > 24) return;
    c.events++;
    c.timedHours += hours;
    if (e.eventType === 'focusTime') { c.focus.hours += hours; c.focus.count++; }

    const others = (e.attendees || []).filter(a => !a.self && !a.resource);
    // organizer.self = this copy sits on the organizer's own calendar. creator.self catches events you put on a shared calendar.
    // Google appointment schedules (booking pages) make YOU the organizer, but someone else picked the time.
    // Their description starts "<b>Booked by</b>\nName\nemail".
    const booked = /^\s*(?:<b>)?Booked by(?:<\/b>)?\s*\n\s*([^\n]+?)\s*\n\s*([^\s<]+@[^\s<]+)/i.exec(e.description || '');
    const organizerIsMe = !booked && (!e.organizer || !!e.organizer.self || !!(e.creator && e.creator.self));
    if (others.length) {
      const bucket = organizerIsMe ? c.mine : c.others;
      bucket.hours += hours;
      bucket.count++;
      if (booked) {
        c.bookingPage.hours += hours;
        c.bookingPage.count++;
        bump(c.organizers, booked[2].toLowerCase(), unescapeHtml(booked[1]), hours);
      } else if (!organizerIsMe && e.organizer) {
        const email = String(e.organizer.email || '').toLowerCase();
        bump(c.organizers, email, e.organizer.displayName || email, hours);
      }
      others.forEach(a => {
        const email = String(a.email || '').toLowerCase();
        bump(c.people, email, a.displayName || email, hours);
      });
      if (me && me.responseStatus === 'needsAction') c.neverAnswered++;
      if (me && me.responseStatus === 'tentative') c.tentative++;
      if (others.length + 1 >= BIG_MEETING) { c.big.hours += hours; c.big.count++; }
      if (!c.biggest || others.length + 1 > c.biggest.people) c.biggest = { people: others.length + 1, title: e.summary || '(no title)', ymd: parts(start).ymd };
    } else if (organizerIsMe) {
      if (e.eventType !== 'focusTime') { c.solo.hours += hours; c.solo.count++; }
    } else {
      c.copied.hours += hours;
      c.copied.count++;
    }

    const r = e.recurringEventId ? c.recurring : c.oneOff;
    r.hours += hours;
    r.count++;
    bump(c.calendars, e._calendar || 'Calendar', e._calendar || 'Calendar', hours);
    const colour = EVENT_COLOURS[e.colorId] || 'No colour picked';
    bump(c.colours, colour, colour, hours);
    const title = String(e.summary || '(no title)').trim();
    bump(c.titles, title.toLowerCase().replace(/\s+/g, ' '), title, hours);
    if (!c.longest || hours > c.longest.hours) c.longest = { hours, title, ymd: parts(start).ymd };

    const p = parts(start);
    c.months[p.month] += hours;
    c.weekdays[p.weekday] += hours;
    c.hours[p.hour]++;
    c.days.add(p.ymd);
    c.dayHours[p.ymd] = (c.dayHours[p.ymd] || 0) + hours;
    // Spread the event over the hours it covers (capped at 12, so a 3-day event doesn't paint the whole week).
    for (let t = start.getTime(), endT = t + Math.min(hours, 12) * 3600000; t < endT;) {
      const next = Math.min((Math.floor(t / 3600000) + 1) * 3600000, endT);
      const q = parts(new Date(t));
      c.weekHours[q.weekday][q.hour] += (next - t) / 3600000;
      t = next;
    }
    if (p.weekday >= 5) c.weekendDays.add(p.ymd);
    else if (p.hour >= 18) c.evenings.add(p.ymd);
  });
  return c;
}

// Booking-page descriptions are HTML: Di&#39;Zhon -> Di'Zhon
function unescapeHtml(s) {
  return String(s).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

// Biggest first, top n, as [name, hours, count].
function topOf(map, n) {
  return [...map.values()].sort((a, b) => b.hours - a.hours).slice(0, n);
}

// "John" <john@x.com>, bob@y.com  ->  [{ name: 'John', email: 'john@x.com' }, { name: '', email: 'bob@y.com' }]
function parseAddresses(list) {
  return String(list || '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(part => {
    const m = part.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/);
    const email = (m ? m[2] : part).trim().toLowerCase();
    return { name: m ? m[1].trim() : '', email };
  }).filter(a => /@/.test(a.email));
}

const ROBOT = /(^|[._-])(no-?reply|do-?not-?reply|notifications?|mailer-daemon|bounce|alerts?|updates?|news(letter)?|info|support|hello|team)([._+-]|@)/i;
function isRobot(email) { return ROBOT.test(String(email)); }

// Count people across a list of address header strings, skipping you and robots.
function tallyPeople(headerLists, myEmail) {
  const map = new Map();
  headerLists.forEach(list => parseAddresses(list).forEach(a => {
    if (a.email === myEmail || isRobot(a.email)) return;
    const v = map.get(a.email) || { name: a.name || a.email, hours: 0, count: 0 };
    v.count++;
    v.hours++; // so topOf() can sort by it
    map.set(a.email, v);
  }));
  return map;
}

// A text bar for a sheet cell: ▇▇▇▇ scaled so the biggest value is `width` long.
function bar(value, max, width) {
  if (!max || !value) return '';
  return '▇'.repeat(Math.max(1, Math.round(value / max * (width || 24))));
}

function peak(arr) { return arr.indexOf(Math.max(...arr)); }

if (typeof module !== 'undefined') {
  module.exports = { unescapeHtml, crunchCalendar, topOf, parseAddresses, isRobot, tallyPeople, bar, peak, EVENT_COLOURS };
}
