import { describe, it, expect } from 'vitest';
import { parseLeadCsv, parseRows } from '../src/utils/leadCsv';

describe('parseRows', () => {
  it('keeps commas, quotes and line breaks inside quoted cells', () => {
    expect(parseRows('a,b\r\n"Acme, Inc","say ""hi""\nthere"\r\n')).toEqual([['a', 'b'], ['Acme, Inc', 'say "hi"\nthere']]);
  });
  it('detects tab and semicolon separators and strips the BOM', () => {
    expect(parseRows('\uFEFFname\temail\nA\ta@x.com')).toEqual([['name', 'email'], ['A', 'a@x.com']]);
    expect(parseRows('name;email\nA;a@x.com')).toEqual([['name', 'email'], ['A', 'a@x.com']]);
  });
});

describe('parseLeadCsv', () => {
  it('maps common header names and skips empty rows', () => {
    const r = parseLeadCsv('Full Name,Mobile Number,Company Name,Deal Value,Notes\nJohn,98765,"Acme, Inc","₹1,500"\n,,,\n,,,,only notes\n,a@x.com,,,');
    expect(r.leads).toEqual([{ name: 'John', phone: '98765', companyName: 'Acme, Inc', dealValue: 1500 }]);
    expect(r.skipped).toBe(2);
    expect(r.unknownHeaders).toEqual(['Notes']);
  });
});
