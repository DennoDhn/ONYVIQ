/**
 * Small games for two, by turns. Pure rules, shared by the server (which decides) and the app
 * (which only draws). Independent of chat, ranks and rights: no points, no stakes, no rankings.
 */

export interface GameRules {
  name: string;
  hint: string;
  cols: number;
  rows: number;
  /** Row up this number of own stones to win. */
  line: number;
  /** Stones fall to the bottom: a move names the column, otherwise the field. */
  drop: boolean;
}

export const GAMES: Record<'four' | 'three', GameRules> = {
  four: { name: 'Vier in einer Reihe', hint: 'Wer zuerst vier eigene Steine in einer Reihe hat, gewinnt.', cols: 7, rows: 6, line: 4, drop: true },
  three: { name: 'Drei in einer Reihe', hint: 'Das kurze Spiel für zwischendurch.', cols: 3, rows: 3, line: 3, drop: false },
};
export type GameId = keyof typeof GAMES;
export const GAME_IDS = Object.keys(GAMES) as GameId[];

export interface Board {
  /** 0 = empty, 1 = first player, 2 = second player; row by row from the top. */
  cells: (0 | 1 | 2)[];
  turn: 1 | 2;
  winner: 0 | 1 | 2;
  /** Fields of the winning row. */
  line: number[];
  full: boolean;
}

/** Field a move ends up on, or null when it is not possible. */
export function target(g: GameRules, cells: readonly number[], move: number): number | null {
  if (!Number.isInteger(move) || move < 0) return null;
  if (!g.drop) return move < cells.length && !cells[move] ? move : null;
  if (move >= g.cols) return null;
  for (let r = g.rows - 1; r >= 0; r--) if (!cells[r * g.cols + move]) return r * g.cols + move;
  return null;
}

function winningLine(g: GameRules, cells: readonly number[], at: number): number[] {
  const who = cells[at];
  const [x, y] = [at % g.cols, Math.floor(at / g.cols)];
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]] as const) {
    const run = [at];
    for (const s of [1, -1]) {
      for (let i = 1; ; i++) {
        const [cx, cy] = [x + dx * i * s, y + dy * i * s];
        if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows || cells[cy * g.cols + cx] !== who) break;
        run.push(cy * g.cols + cx);
      }
    }
    if (run.length >= g.line) return run.sort((a, b) => a - b);
  }
  return [];
}

/** Rebuilds the position from the moves. Returns null when the list contains an impossible move. */
export function replay(id: GameId, moves: readonly number[]): Board | null {
  const g = GAMES[id];
  const b: Board = { cells: Array.from({ length: g.cols * g.rows }, () => 0 as const), turn: 1, winner: 0, line: [], full: false };
  for (const m of moves) {
    const at = b.winner ? null : target(g, b.cells, m);
    if (at === null) return null;
    b.cells[at] = b.turn;
    b.line = winningLine(g, b.cells, at);
    if (b.line.length) b.winner = b.turn;
    b.turn = b.turn === 1 ? 2 : 1;
  }
  b.full = b.cells.every(Boolean);
  return b;
}
