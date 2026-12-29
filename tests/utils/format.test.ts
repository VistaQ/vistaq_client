import { describe, it, expect } from 'vitest';
import { csvCell } from '../../utils/format';

describe('csvCell', () => {
  it('leaves ordinary values as they are', () => {
    expect([csvCell('Mei Ling'), csvCell(1200), csvCell(null)]).toEqual(['Mei Ling', '1200', '']);
  });

  it('keeps a value with a comma, quote or line break in one column', () => {
    expect(csvCell('Tan, Mei Ling')).toBe('"Tan, Mei Ling"');
    expect(csvCell('said "later"')).toBe('"said ""later"""');
    expect(csvCell('no budget\ncall in May')).toBe('"no budget\ncall in May"');
  });
});
