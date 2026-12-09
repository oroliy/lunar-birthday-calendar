// Run with Node.js 20+:
// curl -fLsS https://cdn.jsdelivr.net/npm/lunar-javascript@1.7.7/lunar.js -o /tmp/lunar-1.7.7.js
// LUNAR_JS=/tmp/lunar-1.7.7.js node --test tests/lunar-rollover.test.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

process.env.TZ = 'Asia/Shanghai';

if (!process.env.LUNAR_JS) throw new Error('Set LUNAR_JS to the pinned lunar.js (see command above).');
const lunarScript = readFileSync(process.env.LUNAR_JS, 'utf8');
const page = readFileSync(process.env.LUNAR_PAGE || join(__dirname, '..', 'index.html'), 'utf8');
const appScript = page.match(/<script>([\s\S]*?)<\/script>/)[1];

function appAt(instant, overrides) {
    const time = new Date(instant).valueOf();
    class FixedDate extends Date {
        constructor(...args) {
            super(...(args.length ? args : [time]));
        }
        static now() { return time; }
    }
    const elements = new Map();
    const stored = new Map([['lunarBirthdays', JSON.stringify([{
        id: 'sample', name: '测试', referenceYear: 2026,
        lunarMonth: 12, lunarDay: 6, isLeapMonth: false, ...overrides,
    }])]]);
    let icsFile;
    let downloadName;
    function element() {
        return {
            appendChild() {}, remove() {}, addEventListener() {},
            click() { downloadName = this.download; },
        };
    }
    // Load the actual page script and exercise its render and export entry points.
    const context = {
        Date: FixedDate, TextEncoder, Blob, console, setTimeout() {},
        document: {
            body: element(), documentElement: {}, createElement: element,
            querySelectorAll: () => [],
            getElementById(id) {
                if (!elements.has(id)) elements.set(id, element());
                return elements.get(id);
            },
        },
        localStorage: { getItem: key => stored.get(key) },
        URL: {
            createObjectURL(blob) { icsFile = blob; return 'blob:test'; },
            revokeObjectURL() {},
        },
    };
    runInNewContext(lunarScript + '\n' + appScript, context);
    return {
        preview: [...elements.get('birthdayList').innerHTML.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map(m => m[0]),
        async exportICS() {
            context.generateICS();
            assert.equal(downloadName, 'lunar-birthdays.ics');
            assert.equal(icsFile.type, 'text/calendar;charset=utf-8');
            return icsFile.text();
        },
    };
}

function eventDates(ics) {
    return [...ics.matchAll(/^DTSTART;VALUE=DATE:(\d{8})\r?$/gm)].map(m => m[1]);
}

for (const [instant, expected, lunarYear, count] of [
    ['2026-12-09T12:00:00+08:00', '2027-01-13', 2026, 50],
    ['2027-01-01T00:05:00+08:00', '2027-01-13', 2026, 50],
    ['2027-01-13T00:05:00+08:00', '2027-01-13', 2026, 50],
    ['2027-01-14T00:05:00+08:00', '2028-01-02', 2027, 49],
    ['2027-02-06T00:05:00+08:00', '2028-01-02', 2027, 50],
]) {
    test('preview and ICS agree at ' + instant, async () => {
        const app = appAt(instant);
        const ics = await app.exportICS();
        const dates = eventDates(ics);
        const expectedEnd = expected === '2027-01-13' ? '20270114' : '20280103';
        assert.deepEqual({ preview: app.preview[0], ics: dates[0] }, {
            preview: expected, ics: expected.replaceAll('-', ''),
        });
        assert.equal(app.preview.length, 5);
        assert.equal(dates.length, count);
        assert.ok(ics.includes('UID:sample-' + lunarYear + '@lunar-birthday-calendar\r\n'));
        assert.ok(ics.includes('DTEND;VALUE=DATE:' + expectedEnd + '\r\n'));
    });
}

test('leap month does not silently become a regular month', async () => {
    const app = appAt('2025-07-01T12:00:00+08:00', { lunarMonth: 6, lunarDay: 1, isLeapMonth: true });
    const ics = await app.exportICS();
    assert.deepEqual(app.preview, ['2025-07-25']);
    assert.equal(eventDates(ics)[0], '20250725');
    assert.ok(!ics.includes('UID:sample-2026@'));
});

test('short lunar month does not invent its thirtieth day', async () => {
    const app = appAt('2025-01-01T12:00:00+08:00', { lunarDay: 30 });
    const ics = await app.exportICS();
    assert.ok(!ics.includes('UID:sample-2024@'));
    assert.ok(app.preview.length > 0);
    assert.equal(eventDates(ics)[0], app.preview[0].replaceAll('-', ''));
});
