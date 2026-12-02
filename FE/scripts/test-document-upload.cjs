// Mocked browser regression: no real uploads, cloud storage, or AI requests.
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const localRequire = createRequire(path.join(process.cwd(), 'package.json'));
const { chromium } = process.env.PLAYWRIGHT_MODULE ? require(process.env.PLAYWRIGHT_MODULE) : localRequire('playwright');

function fixturePdf() {
  const stream = 'BT /F1 18 Tf 30 300 Td (Early PDF preview) Tj ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 350 400] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let body = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(body)); body += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(body);
}

(async () => {
  const browser = await chromium.launch({ headless: true,
    ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [], unexpected = [], documents = [];
    let releaseUploads;
    const gate = new Promise(resolve => { releaseUploads = resolve; });
    let inFlight = 0, maxInFlight = 0, uploadCount = 0, contentRequests = 0, processing = 'queued';
    page.on('pageerror', error => errors.push(error.message));
    const pdf = fixturePdf();
    const course = { id: '24', name: 'Vật lí', description: '', readyDocumentCount: 0, documentCount: 0 };
    await page.route('**/api/v1/**', async route => {
      const request = route.request(), p = new URL(request.url()).pathname.replace('/api/v1', '');
      const headers = { 'Access-Control-Allow-Origin': 'http://localhost:5173', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,x-csrf-token', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const reply = (data, extra = {}) => route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ data, ...extra }) });
      if (p === '/auth/me') return reply({ user: { id: '7', role: 'student', fullName: 'Upload fixture' }, csrfToken: 'fixture', schemaVersion: 16 });
      if (p === '/thong-bao-hoc') return reply({ mode: 'transient', notifications: [] });
      if (p === '/courses') return reply([course], { meta: { total: 1 } });
      if (p === '/courses/24') return reply(course);
      if (p === '/courses/24/learning-policy') return reply({ maxDocuments: 50, outlineTimeoutMs: 180000 });
      if (p === '/conversations' || p === '/courses/24/conversations' || p === '/courses/24/learning-sets') return reply([], { meta: { total: 0 } });
      if (p === '/courses/24/documents' && request.method() === 'POST') {
        assert.equal(request.headers()['x-csrf-token'], 'fixture');
        inFlight++; uploadCount++; maxInFlight = Math.max(maxInFlight, inFlight);
        await gate;
        const failed = request.postDataBuffer().includes(Buffer.from('broken.pdf'));
        inFlight--;
        if (failed) return route.fulfill({ status: 422, headers, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INVALID_PDF', message: 'PDF thử nghiệm không hợp lệ.' } }) });
        const document = { id: String(20 + documents.length), courseId: '24', fileName: documents.length ? 'beta.pdf' : 'alpha.pdf',
          status: 'queued', previewAvailable: true, sizeBytes: pdf.length, extractionCompleted: false };
        documents.push(document);
        return reply({ ...document, documentId: document.id, processRequired: true });
      }
      if (p === '/courses/24/documents') return reply(documents.map(document => ({ ...document, status: processing,
        processingStage: processing === 'processing' ? 'tạo biểu diễn' : null })), { meta: { total: documents.length } });
      if (/^\/documents\/\d+$/.test(p)) return reply({ ...documents.find(document => document.id === p.split('/')[2]), status: processing,
        processingStage: processing === 'processing' ? 'tạo biểu diễn' : null });
      if (p.endsWith('/content')) { contentRequests++; return route.fulfill({ status: 200, headers, contentType: 'application/pdf', body: pdf }); }
      unexpected.push(`${request.method()} ${p}`);
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNMOCKED', message: 'Unmocked request' } }) });
    });
    await page.goto((process.env.FE_TEST_URL || 'http://localhost:5173') + '/app/courses/24');
    await page.getByRole('button', { name: 'Tải PDF', exact: true }).click();
    await page.locator('#pdf-upload').setInputFiles(['alpha.pdf', 'beta.pdf', 'broken.pdf'].map(name => ({ name, mimeType: 'application/pdf', buffer: pdf })));
    await page.getByRole('button', { name: 'Tải lên 3 file' }).click();
    const uploads = page.getByRole('list', { name: 'Tài liệu đang tải lên', exact: true });
    await uploads.waitFor();
    assert.equal(await uploads.getByRole('listitem').count(), 3);
    assert.equal(await page.locator('.upload-activity').count(), 0, 'no floating upload popup');
    assert.equal(await page.getByRole('dialog').count(), 0, 'upload dialog closes immediately');
    await page.getByRole('progressbar').first().waitFor();
    await page.locator('a.back-link').click();
    assert.ok(page.url().endsWith('/app/courses'), 'can navigate while uploading');
    assert.equal(await page.locator('.upload-activity').count(), 0, 'no floating popup after navigation');
    await page.getByRole('link', { name: 'Mở môn học', exact: true }).click();
    await uploads.waitFor();
    assert.equal(await uploads.getByRole('listitem').count(), 3, 'pending transfers survive navigation');
    releaseUploads();
    await page.getByText('PDF thử nghiệm không hợp lệ.', { exact: false }).waitFor();
    assert.equal(uploadCount, 3);
    assert.equal(maxInFlight, 2, 'uploads are bounded to two concurrent transfers');
    await page.getByRole('button', { name: 'Mở tài liệu alpha.pdf' }).click();
    await page.locator('canvas').first().waitFor();
    assert.ok(contentRequests > 0, 'PDF is requested while AI is still queued');
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
    processing = 'processing';
    await page.getByText('Đang chuẩn bị dữ liệu hỏi đáp', { exact: true }).first().waitFor({ timeout: 12000 });
    processing = 'ready';
    await page.waitForFunction(() => document.querySelectorAll('.documents-panel .document-status-ready').length === 2, null, { timeout: 12000 });
    assert.equal(await uploads.getByRole('listitem').count(), 1, 'accepted files appear only in document list');
    await page.getByRole('button', { name: 'Ẩn broken.pdf' }).click();
    assert.equal(await uploads.count(), 0);
    assert.equal(await page.locator('.upload-activity').count(), 0);
    assert.deepEqual(unexpected, []);
    assert.deepEqual(errors, []);
    console.log('PASS: upload progress, bounded concurrency, route navigation, early PDF preview, processing updates, completion and upload error');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
