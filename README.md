# Review 2026 for Google Sheets

An Apps Script that reads your 2026 Google Calendar and Gmail and writes a year review into a Google Sheet.

A free tool from [bettersheets.co](https://bettersheets.co/bigyear?ref=github). Made for [Big Year](https://bettersheets.co/bigyear?ref=github), a free 2027 calendar in Google Sheets.

![Review 2026: a year heatmap of booked hours, and totals for the year](images/review-2026-calendar.jpg)

## What it does

It adds a **🗓️ Review 2026** menu to your sheet with two buttons.

**1. Where did my 2026 go? (Calendar)** makes a "My 2026 Calendar" tab with:

- A heatmap of the year, one square per day, darker for more booked hours
- A week grid, hour by hour, showing when you are usually booked
- Hours on your calendar, meetings other people booked, meetings you booked, time just for you
- Who booked your time and who you spent it with
- Your biggest time sinks (events with the same name, added up)
- Hours by month, by calendar and by event colour
- Busiest month, weekday and start time

**2. Add my 2026 inbox (Gmail)** makes a "My 2026 Inbox" tab with:

- Emails received and sent, per month
- Promotions and still-unread counts
- Who wrote to you most and who you wrote to most

It is read only. It never adds, changes, sends or deletes anything in your Calendar or Gmail. It only writes into the spreadsheet it is in. There is no `UrlFetchApp` in the code, so nothing is sent outside your Google account.

## Install

1. Open a new Google Sheet ([sheets.new](https://sheets.new)).
2. Go to **Extensions > Apps Script**.
3. Replace the contents of `Code.gs` with [`Code.js`](Code.js) from this repo.
4. Add a second script file named `Crunch` and paste [`Crunch.js`](Crunch.js) into it.
5. Open **Project Settings** (the gear), tick **Show "appsscript.json" manifest file in editor**, then paste [`appsscript.json`](appsscript.json) into that file. This turns on the Calendar and Gmail advanced services and sets the permissions below.
6. Save, then reload the sheet. The **🗓️ Review 2026** menu appears.
7. Click **1️⃣ Where did my 2026 go?** and approve the permissions.

Google shows an "unverified app" screen because the script is your own copy. Click **Advanced**, then **Go to (project name)**.

Or use [clasp](https://github.com/google/clasp): `clasp create --type sheets`, then `clasp push`.

## Permissions

| Scope | Why |
|---|---|
| `calendar.readonly` | Event times, titles, colours and guest lists, to add up your hours |
| `gmail.readonly` | Only for the inbox button. It counts emails by month and reads the From, To and Cc lines of a sample. It never opens what an email says. Google has no narrower permission that can search by date. |
| `spreadsheets.currentonly` | Write the results into this spreadsheet, and only this one |
| `script.container.ui` | The menu and the pop-up messages |

The menu also has **🔒 What does this read?**, which says the same thing inside the sheet, and **🧹 Start over**, which deletes the result tabs.

## Files

| File | What |
|---|---|
| `Code.js` | Menu, Calendar and Gmail reading, and the report layout |
| `Crunch.js` | The maths: adds up hours, people and titles. No Google services, so it runs in Node too. |
| `test.js` | Local checks for `Crunch.js`: `node test.js` |
| `appsscript.json` | Manifest: advanced services and scopes |

## Big Year

This was built for the Big Year review week. Big Year is a free one page 2027 calendar for Google Sheets: [bettersheets.co/bigyear](https://bettersheets.co/bigyear?ref=github)

## License

MIT
