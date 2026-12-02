// Mocked browser regression: no real calendar writes or AI calls.
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const localRequire = createRequire(path.join(process.cwd(), 'package.json'));
const { chromium } = process.env.PLAYWRIGHT_MODULE ? require(process.env.PLAYWRIGHT_MODULE) : localRequire('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const now = '2026-12-02T09:00:00Z', errors = [], writes = [];
    await page.clock.install({ time: new Date(now) });
    page.on('pageerror', error => errors.push(error.message));
    const base = { courseId: '3', courseName: 'Toán', documentId: '4', pageFrom: 1, pageTo: 5,
      goal: 'Ôn kiến thức nền', requestId: 'a28bfd79-fce0-4bd0-9df8-f214ff63f230',
      reminderMinutes: 10, status: 'planned', version: 1, googleSync: false, syncStatus: 'local' };
    const sessions = [
      { ...base, id: '11', title: 'Buổi từ tuần trước', start: '2026-11-23T12:00:00Z', end: '2026-11-23T13:00:00Z' },
      { ...base, id: '12', title: 'Buổi xác nhận bỏ lỡ', start: '2026-11-30T12:00:00Z', end: '2026-11-30T13:00:00Z' },
      { ...base, id: '13', title: 'Buổi cần học bù', start: '2026-12-01T12:00:00Z', end: '2026-12-01T13:00:00Z' },
    ];
    await page.route('**/api/v1/**', async route => {
      const req = route.request(), url = new URL(req.url()), endpoint = url.pathname.replace('/api/v1', '');
      const reply = (data, extra = {}) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data, ...extra }) });
      const body = req.method() === 'GET' ? null : req.postDataJSON();
      if (body) writes.push({ endpoint, body });
      if (endpoint === '/auth/me') return reply({ user: { id: '7', role: 'student', fullName: 'Người học thử' }, csrfToken: 'fixture', schemaVersion: 16 });
      if (endpoint === '/thong-bao-hoc') return reply({ notifications: [], unreadCount: 0 });
      if (endpoint === '/courses') return reply([{ id: '3', name: 'Toán' }], { meta: { total: 1 } });
      if (endpoint === '/ket-noi/google') return reply({ status: 'disconnected', configured: false });
      if (endpoint === '/lich-hoc/qua-han') return reply({ sessions: sessions.filter(s => s.status === 'planned' && !s.attendance && new Date(s.end) <= new Date(now)), hasMore: false, serverNow: now });
      if (endpoint === '/lich-hoc') return reply({ sessions: sessions.filter(s => s.start < url.searchParams.get('to') && s.end > url.searchParams.get('from')), serverNow: now });
      const match = endpoint.match(/^\/lich-hoc\/(\d+)(?:\/(.+))?$/);
      if (match) {
        const session = sessions.find(s => s.id === match[1]);
        if (req.method() === 'GET') return reply(session);
        assert.equal(req.headers()['x-csrf-token'], 'fixture');
        if (match[2] === 'goi-y-doi-gio') {
          assert.equal(body.constraints.week, '2026-11-30');
          assert.equal(body.constraints.goals[0].documentId, session.documentId);
          return reply({ version: session.version, slots: [{ requestId: 'fixture-slot', start: '2026-12-03T12:00:00Z', end: '2026-12-03T13:00:00Z' }] });
        }
        assert.equal(body.version, session.version);
        if (match[2] === 'xac-nhan-da-hoc') session.attendance = { source: 'self_report', reportedAt: now };
        else if (match[2] === 'bo-qua') { session.status = 'cancelled'; session.missedAt = now; }
        else if (req.method() === 'PATCH') {
          assert.equal(body.session.documentId, session.documentId);
          session.moveHistory = [{ from: { start: session.start, end: session.end }, to: { start: body.session.start, end: body.session.end }, at: now, reason: 'makeup' }];
          session.start = body.session.start; session.end = body.session.end; session.movedAt = now;
        } else throw new Error(`Unexpected write: ${endpoint}`);
        session.version++;
        return reply(session);
      }
      throw new Error(`Unmocked request: ${req.method()} ${endpoint}`);
    });
    const openSession = async title => {
      await page.locator('.calendar-overdue-item').filter({ hasText: title }).getByRole('button').click();
      return page.getByRole('dialog');
    };
    await page.goto(`${process.env.FE_TEST_URL || 'http://localhost:5173'}/app/study-calendar?date=2026-11-30`);
    await page.getByRole('heading', { name: 'Buổi quá hạn cần xác nhận' }).waitFor();
    assert.equal(await page.locator('.calendar-overdue-item').count(), 3);
    let dialog = await openSession('Buổi từ tuần trước');
    await dialog.getByRole('button', { name: 'Tôi đã học', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.locator('.calendar-overdue-item').filter({ hasText: 'Buổi từ tuần trước' }).waitFor({ state: 'hidden' });
    assert.equal(sessions[0].status, 'planned');
    dialog = await openSession('Buổi xác nhận bỏ lỡ');
    await dialog.getByRole('button', { name: 'Bỏ qua buổi này', exact: true }).click();
    assert.equal(writes.filter(w => w.endpoint.endsWith('/bo-qua')).length, 0);
    await dialog.getByRole('button', { name: 'Xác nhận bỏ lỡ', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.locator('.calendar-event-missed').first().waitFor();
    assert.match(await page.locator('.calendar-week-progress').innerText(), /0\/2 buổi/);
    dialog = await openSession('Buổi cần học bù');
    await dialog.getByRole('button', { name: 'Sắp xếp học bù', exact: true }).click();
    assert.equal(await dialog.locator('input[type=date]').inputValue(), '2026-11-30');
    const free = dialog.getByRole('group', { name: 'Giờ có thể học', exact: true });
    await free.getByRole('button', { name: 'Thêm khoảng giờ', exact: true }).click();
    await free.getByRole('combobox').selectOption('4');
    await dialog.getByRole('button', { name: 'Tìm giờ phù hợp', exact: true }).click();
    await dialog.getByRole('button', { name: 'Xác nhận dời', exact: true }).waitFor();
    assert.equal(writes.filter(w => w.endpoint === '/lich-hoc/13').length, 0);
    await dialog.getByRole('button', { name: 'Xác nhận dời', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.locator('.calendar-overdue').waitFor({ state: 'hidden' });
    await page.locator('.calendar-event-moved').first().waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.locator('.calendar-event-moved').first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ passed: true, mockedApis: true, realWrites: false, checks: ['previous-week backlog', 'self-reported attendance', 'explicit skip', 'weekly progress', 'makeup preview and confirmation', 'mobile layout'] }));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
