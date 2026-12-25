import { describe, expect, it } from 'vitest';
import { replay } from '../../src/domain/games';

describe('games', () => {
  it('four: stones fall, rows win in every direction', () => {
    expect(replay('four', [3])!.cells[5 * 7 + 3]).toBe(1);
    expect(replay('four', [0, 0, 1, 1, 2, 2, 3])!.winner).toBe(1);
    expect(replay('four', [0, 1, 0, 1, 0, 1, 0])!.winner).toBe(1);
    expect(replay('four', [0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3])!).toMatchObject({ winner: 1, line: [17, 23, 29, 35] });
    expect(replay('four', [6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3])!.winner).toBe(1);
    expect(replay('four', [6, 0, 0, 1])!.winner).toBe(0);
  });
  it('refuses impossible moves and moves after the end', () => {
    expect(replay('four', [0, 0, 0, 0, 0, 0, 0])).toBeNull();
    expect(replay('four', [7])).toBeNull();
    expect(replay('four', [-1])).toBeNull();
    expect(replay('four', [0.5])).toBeNull();
    expect(replay('three', [4, 4])).toBeNull();
    expect(replay('three', [0, 3, 1, 4, 2, 5])).toBeNull();
  });
  it('three: a full board without a row is a draw', () => {
    expect(replay('three', [0, 1, 2, 4, 3, 5, 7, 6, 8])).toMatchObject({ winner: 0, full: true });
  });
});
