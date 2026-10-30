import { describe, expect, it } from 'vitest';
import { isValidNric, normaliseNric } from './validation';
import { matchesQuery } from './filter';
import { qs } from '../api/client';

describe('NRIC validation', () => {
  it.each(['S1234567D', 'T0123456A', 'F9999999X', 'G1234567K', 'M1234567L'])('accepts %s', (v) => {
    expect(isValidNric(v)).toBe(true);
  });
  it.each(['', 'A1234567D', 'S123456D', 'S12345678D', 's1234567d', 'S1234567'])('rejects "%s"', (v) => {
    expect(isValidNric(v)).toBe(false);
  });
  it('normalises case and whitespace', () => {
    expect(normaliseNric('  s1234567d ')).toBe('S1234567D');
  });
});

describe('matchesQuery', () => {
  const row = { name: 'Tan Ah Kow', ward: 3 };
  it('is case-insensitive and matches numbers', () => {
    expect(matchesQuery(row, 'ah k', ['name'])).toBe(true);
    expect(matchesQuery(row, '3', ['ward'])).toBe(true);
    expect(matchesQuery(row, 'lim', ['name'])).toBe(false);
  });
  it('matches everything for an empty query', () => {
    expect(matchesQuery(row, '  ', ['name'])).toBe(true);
  });
});

describe('qs', () => {
  it('skips empty values and encodes the rest', () => {
    expect(qs({ q: 'tan ah', status: '', page: undefined })).toBe('?q=tan+ah');
    expect(qs({})).toBe('');
  });
});

describe('formatDate', () => {
  it('shows a DATE column value as the same calendar day', async () => {
    const { formatDate } = await import('./format');
    expect(formatDate('1978-05-16')).toBe(new Date(1978, 4, 16).toLocaleDateString('en-SG', { dateStyle: 'medium' }));
    expect(formatDate(null)).toBe('—');
  });
});
