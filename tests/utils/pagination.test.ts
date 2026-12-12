import { parsePagination } from '../../src/utils/pagination';

describe('parsePagination', () => {
  it('should fall back to the defaults when nothing is given', () => {
    expect(parsePagination(undefined, undefined)).toEqual({
      page: 1,
      limit: 24,
      offset: 0,
    });
  });

  it('should read a page and limit out of query strings', () => {
    expect(parsePagination('3', '10')).toEqual({
      page: 3,
      limit: 10,
      offset: 20,
    });
  });

  it('should cap the limit at 50', () => {
    const { limit } = parsePagination('1', '500');
    expect(limit).toBe(50);
  });

  it('should fall back on values that are not positive integers', () => {
    for (const value of ['0', '-4', '2.5', 'abc', '', ['1', '2']]) {
      expect(parsePagination(value, undefined).page).toBe(1);
    }
  });

  it('should keep the offset a safe integer for an absurd page', () => {
    const { offset } = parsePagination('1e308', '50');
    expect(Number.isSafeInteger(offset)).toBe(true);
  });
});
