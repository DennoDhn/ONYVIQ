import { useEffect, useState } from 'react';
import { GamesIcon } from '../../../design/icons/more';
import { GAMES, GAME_IDS, replay, target, type GameId } from '../../../domain/games';
import type { GameMatch, Id } from '../../../domain/types';
import { useApp } from '../../../state/core';
import { Button } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { attempt } from '../actions';
import { api } from '../client';
import { useAccount } from '../state';

/** Small games between two people who already talk (module `games`). The server decides every move. */
export function Games({ conversationId, open, onOpen, onClose }: { conversationId: Id; open: boolean; onOpen: () => void; onClose: () => void }) {
  const m = useAccount((s) => s.games[conversationId]);
  const me = useApp((s) => s.me?.id);
  const link = useApp((s) => s.link);
  const peer = useApp((s) => s.profiles[s.conversations[conversationId]?.peerId ?? '']?.nick) ?? 'Die andere Person';
  const [busy, setBusy] = useState(false);
  const put = (x: GameMatch | null) => x && useAccount.setState((s) => ({ games: { ...s.games, [conversationId]: x } }));
  // After an interruption the position may have moved on.
  useEffect(() => {
    if (link === 'online') void attempt(() => api<{ match: GameMatch | null }>('GET', `/conversations/${conversationId}/game`)).then((r) => r && put(r.match));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, link]);
  const act = async (path: string, body?: object) => {
    if (busy) return;
    setBusy(true);
    put((await attempt(() => api<GameMatch>('POST', path, body))) ?? null);
    setBusy(false);
  };

  const running = m?.status === 'invited' || m?.status === 'active';
  const b = m && replay(m.game, m.moves);
  const mine = m?.playerA === me ? 1 : 2;
  const myTurn = m?.status === 'active' && b?.turn === mine;
  const state = !m || !b ? '' : m.status === 'invited' ? (m.playerA === me ? `Einladung gesendet. ${peer} entscheidet.` : `${peer} lädt dich ein.`) : m.status === 'active' ? (myTurn ? 'Du bist am Zug.' : `${peer} ist am Zug.`) : m.status === 'finished' ? (m.winnerId ? (m.winnerId === me ? 'Du hast gewonnen.' : `${peer} hat gewonnen.`) : 'Unentschieden.') : m.status === 'declined' ? 'Einladung abgelehnt.' : 'Spiel beendet.';

  return (
    <>
      {running && (
        <div className="banner banner--accent game-bar" role="status">
          <GamesIcon size={16} aria-hidden="true" />
          <span>
            {GAMES[m!.game].name}: {state}
          </span>
          <button className="text-link" onClick={onOpen}>
            Öffnen
          </button>
        </div>
      )}
      <Sheet open={open} onClose={onClose} title={m && running ? GAMES[m.game].name : 'Zusammen spielen'} subtitle={m && running ? GAMES[m.game].hint : `Nur zum Spaß: keine Punkte, keine Ranglisten.`}>
        {m && b && (running || m.status === 'finished') && m.status !== 'invited' && <GameBoard game={m.game} cells={b.cells} line={b.line} mine={mine} active={!!myTurn && !busy} onMove={(at) => void act(`/games/${m.id}/move`, { at, count: m.moves.length })} />}
        {state && (
          <p className="game-state" role="status">
            {state}
          </p>
        )}
        {m?.status === 'invited' && m.playerB === me ? (
          <div className="row-wrap">
            <Button variant="primary" disabled={busy} onClick={() => void act(`/games/${m.id}/respond`, { accept: true })}>
              Mitspielen
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => void act(`/games/${m.id}/respond`, { accept: false })}>
              Ablehnen
            </Button>
          </div>
        ) : running ? (
          <Button variant="ghost" disabled={busy} onClick={() => void act(`/games/${m!.id}/leave`)}>
            Spiel beenden
          </Button>
        ) : (
          <ul className="menu">
            {GAME_IDS.map((g) => (
              <li key={g}>
                <button className="menu__item" disabled={busy} onClick={() => void act(`/conversations/${conversationId}/game`, { game: g })}>
                  <GamesIcon size={18} aria-hidden="true" />
                  <span>
                    {GAMES[g].name}
                    <span className="menu__sub">{GAMES[g].hint}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </>
  );
}


function GameBoard({ game, cells, line, mine, active, onMove }: { game: GameId; cells: readonly (0 | 1 | 2)[]; line: number[]; mine: 1 | 2; active: boolean; onMove: (at: number) => void }) {
  const g = GAMES[game];
  return (
    <div className={`board board--${game}`} style={{ ['--cols' as string]: g.cols }} role="group" aria-label="Spielfeld">
      {cells.map((c, i) => {
        const [col, row] = [i % g.cols, Math.floor(i / g.cols)];
        const move = g.drop ? col : i;
        const free = target(g, cells, move) !== null;
        const who = c === 0 ? 'leer' : c === mine ? 'dein Stein' : 'anderer Stein';
        return (
          <button
            key={i}
            className={`board__cell ${c ? `is-${c === mine ? 'mine' : 'theirs'}` : ''} ${line.includes(i) ? 'is-line' : ''}`}
            disabled={!active || !free}
            // With falling stones one button per column is enough for the keyboard.
            tabIndex={g.drop && row > 0 ? -1 : 0}
            onClick={() => onMove(move)}
            aria-label={`Spalte ${col + 1}, Reihe ${row + 1}: ${who}`}
          />
        );
      })}
    </div>
  );
}
