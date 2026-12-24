process.env.SUPABASE_URL = 'http://127.0.0.1:9'; // unreachable: these tests need no DB
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';

const { runPool, toVCard, waLink, smsLink } = await import('../services/campaignSend.js');
const { isTransientMailError } = await import('../services/email.js');

describe('send pool', () => {
  it('delivers every item once and never exceeds the concurrency', async () => {
    let inFlight = 0, peak = 0;
    const seen = [];
    const c = await runPool([...Array(50).keys()], async (i) => {
      inFlight++; peak = Math.max(peak, inFlight);
      await new Promise(r => setTimeout(r, 2));
      seen.push(i); inFlight--;
    }, { concurrency: 4 });
    expect(c.sent).toBe(50);
    expect(new Set(seen).size).toBe(50);
    expect(peak).toBeLessThanOrEqual(4);
  });

  it('counts skips separately from failures', async () => {
    const c = await runPool([1, 2, 3, 4], async (i) => {
      if (i === 2) throw Object.assign(new Error('no email'), { skip: true });
      if (i === 3) throw new Error('bounced');
    }, { concurrency: 1 });
    expect(c).toMatchObject({ sent: 2, skipped: 1, failed: 1, lastError: 'bounced', aborted: null });
  });

  it('stops after 25 failures in a row (provider refusing)', async () => {
    let calls = 0;
    const c = await runPool([...Array(100).keys()], async () => { calls++; throw new Error('421 slow down'); }, { concurrency: 1 });
    expect(c.aborted).toBe('failed');
    expect(calls).toBe(25);
  });

  it('respects the per-minute limit', async () => {
    const t0 = Date.now();
    await runPool([1, 2, 3, 4, 5], async () => {}, { concurrency: 5, perMinute: 600 }); // one per 100 ms
    expect(Date.now() - t0).toBeGreaterThanOrEqual(380);
  });

  it('stops when cancelled', async () => {
    let n = 0;
    const c = await runPool([...Array(100).keys()], async () => { n++; }, { concurrency: 1, isCancelled: () => n >= 10 });
    expect(c.aborted).toBe('cancelled');
    expect(c.sent).toBe(10);
  });
});

describe('hand-sent links and contacts', () => {
  it('builds WhatsApp and SMS links with the message encoded', () => {
    expect(waLink('919876543210', 'Hi Asha & co?')).toBe('https://wa.me/919876543210?text=Hi%20Asha%20%26%20co%3F');
    expect(smsLink('919876543210', 'Hi')).toBe('sms:+919876543210?&body=Hi');
  });
  it('exports valid phones as vCards and skips the rest', () => {
    const v = toVCard([{ name: 'Asha, Rao', phone: '+91 98765 43210', email: 'a@x.in' }, { name: 'Bad', phone: '123' }]);
    expect(v).toContain('FN:Asha\\, Rao');
    expect(v).toContain('TEL;TYPE=CELL:+919876543210');
    expect(v).not.toContain('Bad');
    expect(v.match(/BEGIN:VCARD/g)).toHaveLength(1);
  });
});

describe('mail errors', () => {
  it('treats throttling and dropped connections as retryable, bounces as final', () => {
    expect(isTransientMailError({ responseCode: 421 })).toBe(true);
    expect(isTransientMailError({ responseCode: 451 })).toBe(true);
    expect(isTransientMailError({ code: 'ECONNECTION' })).toBe(true);
    expect(isTransientMailError({ responseCode: 550 })).toBe(false);
    expect(isTransientMailError(new Error('x'))).toBe(false);
  });
});

describe('concurrent send safety', () => {
  it('never reserves past the last recipient with uneven batches', async () => {
    const seen = [];
    const result = await runPool([1, 2, 3, 4], async lead => seen.push(lead), { concurrency: 3 });
    expect(seen.sort()).toEqual([1, 2, 3, 4]);
    expect(result.sent).toBe(4);
  });
  it('rechecks cancellation after a rate-limit wait', async () => {
    let stop = false;
    const seen = [];
    const result = await runPool([1, 2, 3], async lead => {
      seen.push(lead);
      stop = true;
    }, { concurrency: 3, perMinute: 600, isCancelled: () => stop });
    expect(seen).toEqual([1]);
    expect(result.aborted).toBe('cancelled');
  });
});
