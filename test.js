// node docs/scripts/review-2026/test.js  (local checks for Crunch.js)
const assert = require('assert');
const { crunchCalendar, topOf, tallyPeople, isRobot, bar, peak } = require('./Crunch.js');

// Parts in UTC for the test.
const parts = d => ({ ymd: d.toISOString().slice(0, 10), month: d.getUTCMonth(), weekday: (d.getUTCDay() + 6) % 7, hour: d.getUTCHours() });
const ev = (o) => Object.assign({ status: 'confirmed', iCalUID: Math.random().toString(36), _calendar: 'Work' }, o);
const t = (s, hrs) => ({ start: { dateTime: s }, end: { dateTime: new Date(new Date(s).getTime() + hrs * 3600000).toISOString() } });
const me = { email: 'me@x.com', self: true, responseStatus: 'accepted' };
const boss = { email: 'boss@x.com', displayName: 'Boss' };

const events = [
  // booked by boss, 2h, Monday 2026-03-02 10:00
  ev({ ...t('2026-03-02T10:00:00Z', 2), summary: 'Weekly sync', recurringEventId: 'r1', organizer: { email: 'boss@x.com', displayName: 'Boss' }, attendees: [me, boss] }),
  // same meeting duplicated on a second calendar -> counted once
  { ...ev({ ...t('2026-03-02T10:00:00Z', 2), summary: 'Weekly sync', organizer: { email: 'boss@x.com' }, attendees: [me, boss] }), iCalUID: 'dup' },
  { ...ev({ ...t('2026-03-02T10:00:00Z', 2), summary: 'Weekly sync', organizer: { email: 'boss@x.com' }, attendees: [me, boss] }), iCalUID: 'dup', _calendar: 'Side' },
  // I booked, 1h, with Ana, Saturday evening
  ev({ ...t('2026-03-07T19:00:00Z', 1), summary: 'Coffee', organizer: { self: true }, attendees: [me, { email: 'ana@x.com', displayName: 'Ana' }], colorId: '11' }),
  // solo 3h, weekday evening
  ev({ ...t('2026-04-01T18:30:00Z', 3), summary: 'Gym', organizer: { self: true }, colorId: '2' }),
  // declined -> skipped
  ev({ ...t('2026-04-02T09:00:00Z', 1), organizer: { email: 'boss@x.com' }, attendees: [{ ...me, responseStatus: 'declined' }, boss] }),
  // all-day
  ev({ start: { date: '2026-05-01' }, end: { date: '2026-05-02' }, summary: 'Holiday' }),
  // cancelled, birthday, working location -> skipped
  ev({ ...t('2026-05-03T09:00:00Z', 1), status: 'cancelled' }),
  ev({ start: { date: '2026-06-01' }, end: { date: '2026-06-02' }, eventType: 'birthday' }),
  ev({ ...t('2026-06-03T09:00:00Z', 8), eventType: 'workingLocation' }),
  // never answered invite, 0.5h
  ev({ ...t('2026-06-04T15:00:00Z', 0.5), summary: 'Intro', organizer: { email: 'sam@y.com', displayName: 'Sam' }, attendees: [{ ...me, responseStatus: 'needsAction' }, { email: 'sam@y.com' }] }),
  // copied onto a shared calendar, no guests, organizer not me
  ev({ ...t('2026-06-05T15:00:00Z', 1), summary: 'Team offsite', organizer: { email: 'team@group.calendar.google.com' } }),
];
const c = crunchCalendar(events, parts);
assert.strictEqual(c.others.hours, 4.5);       // 2 (weekly sync) + 2 (dup, counted once across 2 calendars) + 0.5 (intro)
assert.strictEqual(c.others.count, 3);
assert.strictEqual(c.mine.hours, 1);
assert.strictEqual(c.solo.hours, 3);
assert.strictEqual(c.copied.hours, 1);
assert.strictEqual(c.declined, 1);
assert.strictEqual(c.allDay, 1);
assert.strictEqual(c.cancelled, 1);
assert.strictEqual(c.neverAnswered, 1);
assert.strictEqual(c.timedHours, 9.5);
assert.deepStrictEqual(topOf(c.organizers, 3).map(o => [o.name, o.hours]), [['Boss', 4], ['Sam', 0.5]]);
assert.strictEqual(c.weekendDays.size, 1);
assert.strictEqual(c.evenings.size, 1);
assert.strictEqual(c.recurring.hours, 2);
assert.strictEqual(topOf(c.titles, 1)[0].name, 'Weekly sync');
assert.strictEqual(topOf(c.titles, 1)[0].hours, 4);
assert.strictEqual(c.colours.get('Tomato').hours, 1);
assert.strictEqual(c.colours.get('Sage').hours, 3);
assert.strictEqual(peak(c.months), 2); // March

assert.ok(isRobot('no-reply@x.com') && isRobot('notifications@github.com') && isRobot('news@shop.com'));
assert.ok(!isRobot('ana@x.com') && !isRobot('andrew@bettersheets.co'));
const people = tallyPeople(['"Ana" <ana@x.com>, me@x.com', 'ana@x.com', 'noreply@x.com'], 'me@x.com');
assert.strictEqual(people.get('ana@x.com').count, 2);
assert.ok(!people.has('me@x.com') && !people.has('noreply@x.com'));
assert.strictEqual(bar(10, 10, 5), '▇▇▇▇▇');
assert.strictEqual(bar(0, 10, 5), '');
console.log('review-2026: all checks pass');

// Booking-page appointments: I'm the organizer, but the client picked the time.
const appt = crunchCalendar([ev({ ...t('2026-11-16T06:00:00Z', 1), summary: 'Better Sheets 1 on 1 (Pat)', organizer: { self: true }, creator: { self: true },
  description: '<b>Booked by</b>\nPat Lee\npat@x.com\n<br><b>Google Sheet</b>\nhelp', attendees: [me, { email: 'pat@x.com' }] })], parts);
assert.strictEqual(appt.others.hours, 1);
assert.strictEqual(appt.mine.hours, 0);
assert.strictEqual(appt.bookingPage.count, 1);
assert.strictEqual(topOf(appt.organizers, 1)[0].name, 'Pat Lee');
console.log('review-2026: booking-page checks pass');
assert.strictEqual(require('./Crunch.js').unescapeHtml('Di&#39;Zhon &amp; Co'), "Di'Zhon & Co");
