import { resetDb } from './_setup.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { closePool, query } from '../src/db/pool.js';
import { handleAlertEmail, jobLinkFrom, platformFromSender, runMailIntake } from '../src/services/mailIntake.js';

before(resetDb);
after(closePool);

function fakeIntake() {
  const calls = [];
  let id = 100;
  const fn = async (input, source) => { calls.push({ input, source }); return { job: { id: ++id }, duplicate: false }; };
  fn.calls = calls;
  return fn;
}

test('recognises alert senders and pulls a clean job link', () => {
  assert.equal(platformFromSender('Upwork <donotreply@upwork.com>'), 'upwork');
  assert.equal(platformFromSender('مستقل <no-reply@mostaql.com>'), 'mostaql');
  assert.equal(platformFromSender('friend@gmail.com'), null);
  assert.equal(jobLinkFrom('see https://www.upwork.com/jobs/~0123abc?source=rss&x=1 now', 'upwork'), 'https://www.upwork.com/jobs/~0123abc');
  assert.equal(jobLinkFrom('<a href="https://mostaql.com/project/987654-تصميم">', 'mostaql'), 'https://mostaql.com/project/987654-تصميم');
  assert.equal(jobLinkFrom('https://khamsat.com/community/requests/55555-x.', 'khamsat'), 'https://khamsat.com/community/requests/55555-x');
});

test('turns an alert email into one job and never imports it twice', async () => {
  const intake = fakeIntake();
  const mail = { messageId: '<a1@mostaql.com>', from: 'no-reply@mostaql.com', subject: 'مشروع جديد: تحويل ملفات PDF',
    text: 'مطلوب تحويل 30 ملف PDF إلى Word مع الحفاظ على التنسيق https://mostaql.com/project/1234-pdf' };
  const first = await handleAlertEmail(mail, intake);
  assert.equal(first.platform, 'mostaql');
  assert.equal(intake.calls[0].source, 'email');
  assert.equal(intake.calls[0].input.url, 'https://mostaql.com/project/1234-pdf');
  const second = await handleAlertEmail(mail, intake);
  assert.equal(second.skipped, 'seen');
  assert.equal(intake.calls.length, 1);
  const [row] = await query('SELECT job_id FROM mail_seen WHERE message_id = ?', ['<a1@mostaql.com>']);
  assert.equal(row.job_id, 101);
});

test('splits a Mostaql digest into one job per project, best matches first', async () => {
  const intake = fakeIntake();
  const html = `<h2>مشاريع برمجة، تطوير المواقع والتطبيقات</h2>
    <a href="https://mostaql.com/project/111-logo">تصميم شعار لمطعم</a><p>مطلوب شعار بسيط</p>
    <a href="https://mostaql.com/r?u=https%3A%2F%2Fmostaql.com%2Fproject%2F222-bot%3Futm%3Dmail">برمجة بوت تليجرام لمتجر</a><p>بوت يستقبل الطلبات ويرسلها إلى جوجل شيت</p>
    <a href="https://mostaql.com/project/222-bot">عرض المشروع</a>
    <a href="https://mostaql.com/project/333-pdf">تحويل ملفات PDF إلى Word</a><p>30 ملف مع الحفاظ على التنسيق</p>`;
  const out = await handleAlertEmail({ messageId: '<digest1@mostaql.com>', from: 'مستقل <no-reply@mostaql.com>',
    subject: 'مشاريع برمجة، تطوير المواقع والتطبيقات', text: 'digest', html }, intake, { limit: 2, keywords: ['بوت', 'pdf', 'word'] });
  assert.equal(out.digest, 3);
  assert.equal(out.jobIds.length, 2);
  const urls = intake.calls.map((c) => c.input.url);
  assert.deepEqual(urls.sort(), ['https://mostaql.com/project/222-bot', 'https://mostaql.com/project/333-pdf']);
  const bot = intake.calls.find((c) => c.input.url.endsWith('222-bot'));
  assert.match(bot.input.text, /برمجة بوت تليجرام لمتجر/);
  assert.match(bot.input.text, /جوجل شيت/);
});

test('ignores mail that is not from a job platform', async () => {
  const intake = fakeIntake();
  const out = await handleAlertEmail({ messageId: '<x@gmail.com>', from: 'friend@gmail.com', subject: 'hi', text: 'lunch tomorrow?' }, intake);
  assert.equal(out.skipped, 'not a job alert');
  assert.equal(intake.calls.length, 0);
});

test('reads the inbox read-only and reports a bad App Password clearly', async () => {
  const opened = [];
  const okClient = () => ({
    connect: async () => {}, logout: async () => {},
    getMailboxLock: async (box, opts) => { opened.push(opts); return { release() {} }; },
    search: async () => [7],
    fetchOne: async () => ({ source: Buffer.from('From: Upwork <donotreply@upwork.com>\r\nSubject: New job: Excel cleanup\r\nMessage-ID: <u7@upwork.com>\r\n\r\nClean a 2,000-row Excel sheet. https://www.upwork.com/jobs/~777\r\n') }),
  });
  const intake = fakeIntake();
  const out = await runMailIntake({ intake, clientFactory: okClient });
  assert.equal(out.error, null);
  assert.equal(out.imported, 1);
  assert.equal(opened[0].readOnly, true);
  assert.equal(intake.calls[0].input.url, 'https://www.upwork.com/jobs/~777');

  const badClient = () => ({ connect: async () => { throw Object.assign(new Error('auth'), { authenticationFailed: true }); }, logout: async () => {} });
  const bad = await runMailIntake({ intake, clientFactory: badClient });
  assert.match(bad.error, /App Password/);
});
