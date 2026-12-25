import { useState } from 'react';
import type { RoomKind, Topic } from '../../domain/types';
import { ROOM_KIND } from '../../domain/rooms';
import { useCommunities } from '../../state/communities';
import { applyForRoom } from '#adapter/communities';
import { Sheet } from '../../design/components/Sheet';
import { Button } from '../../design/components/primitives';

const KINDS: RoomKind[] = ['open', 'moderated', 'protected', 'invite', 'private'];

/** Application for an own room. The team decides; nothing is published by itself. */
export function ApplySheet({ world, onClose }: { world?: Topic; onClose: () => void }) {
  const topics = useCommunities((s) => s.topics).filter((t) => (world?.areaId ? t.areaId === world.areaId : !t.areaId));
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [topicId, setTopic] = useState(world?.id ?? '');
  const [kind, setKind] = useState<RoomKind>('open');
  const [busy, setBusy] = useState(false);
  const valid = !busy && name.trim().length >= 3 && desc.trim().length >= 10;
  return (
    <Sheet
      open
      onClose={onClose}
      title="Raum beantragen"
      subtitle="Dein Antrag geht an das Team. Es prüft Thema und Regeln und antwortet dir in den Mitteilungen."
      initialFocus="input"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            disabled={!valid}
            onClick={async () => {
              setBusy(true);
              const done = await applyForRoom({ name, description: desc, topicId: topicId || undefined, kind });
              setBusy(false);
              if (done) onClose();
            }}
          >
            Einreichen
          </Button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Name</span>
        <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="z. B. Brettspielabend" />
      </label>
      <label className="field">
        <span className="field-label">Worum soll es gehen?</span>
        <textarea className="input input--area" value={desc} maxLength={280} onChange={(e) => setDesc(e.target.value)} placeholder="Kurz beschreiben, für wen der Raum gedacht ist." />
        <span className="hint num">{desc.length}/280</span>
      </label>
      {topics.length > 0 && (
        <label className="field">
          <span className="field-label">Thema</span>
          <select className="input" value={topicId} onChange={(e) => setTopic(e.target.value)}>
            <option value="">Weiß ich nicht genau</option>
            {topics
              .filter((t) => !t.parentId)
              .map((w) => (
                <optgroup key={w.id} label={w.name}>
                  <option value={w.id}>{w.name} (allgemein)</option>
                  {topics
                    .filter((t) => t.parentId === w.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </optgroup>
              ))}
          </select>
        </label>
      )}
      <label className="field">
        <span className="field-label">Zugang</span>
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as RoomKind)}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {ROOM_KIND[k].label}
            </option>
          ))}
        </select>
        <span className="hint">{ROOM_KIND[kind].hint}</span>
      </label>
    </Sheet>
  );
}
