import { Suspense, useEffect, useMemo, useState } from 'react';

import { ImagePlus, More, PrivateChat } from '../../design/icons';
import { Archive, ArchiveOut, BellOff, EyeOff, Flag, GamesIcon, ImageOff, Inbox, ShieldBan, Star } from '../../design/icons/more';
import type { Conversation, Id } from '../../domain/types';
import { dmChannel, useApp } from '../../state/store';
import { askImageConsent, loadProfile, markConversationRead, requestContact, respondRequest, setConversationFlags, setImagesAllowed, toggleBlock } from '#adapter/later';
import { ui } from '../../state/ui';
import { Games, NoticeBell } from '#adapter/ui';
import { navigate } from '../../app/router';
import { Sheet } from '../../design/components/Sheet';
import { Avatar, Button, EmptyState, IconButton, PRESENCE_LABEL } from '../../design/components/primitives';
import { ChatView } from '../global/ChatView';
import { EclipseHeader, EclipseSegmented } from '../../design/eclipse/Eclipse';

type Tab = 'all' | 'requests' | 'archive';

export function PrivateScreen({ conversationId }: { conversationId?: string }) {
  return (
    <div className={`screen screen--split ${conversationId ? 'has-detail' : ''}`}>
      <InboxList activeId={conversationId} />
      <div className="split-detail">
        {conversationId ? (
          <ConversationView id={conversationId} />
        ) : (
          <EmptyState icon={<PrivateChat size={22} />} title="Deine privaten Gespräche">
            Private Nachrichten beginnen immer mit einer Anfrage. Erst wenn sie angenommen ist, könnt ihr schreiben.
          </EmptyState>
        )}
      </div>
    </div>
  );
}

const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });
function when(t: number) {
  const d = new Date(t);
  return d.toDateString() === new Date().toDateString() ? timeFmt.format(t) : dayFmt.format(t);
}

function InboxList({ activeId }: { activeId?: string }) {
  const conversations = useApp((s) => s.conversations);
  const meId = useApp((s) => s.me?.id);
  const blocked = useApp((s) => s.blocked);
  const [tab, setTab] = useState<Tab>('all');
  const list = useMemo(() => Object.values(conversations).filter((c) => !blocked.includes(c.peerId)).sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.lastActivity - a.lastActivity), [conversations, blocked]);
  const requests = list.filter((c) => c.state === 'pending' && c.requestedBy !== meId);
  const shown = tab === 'requests' ? requests : tab === 'archive' ? list.filter((c) => c.archived) : list.filter((c) => !c.archived && !(c.state === 'pending' && c.requestedBy !== meId) && c.state !== 'declined' && !(c.state === 'ended' && !c.last));
  return (
    <section className="split-list" aria-label="Private Nachrichten">
      <EclipseHeader
        className="ec-page"
        top={
          <>
            <h1 className="page-head__title ec-page__title">Privat</h1>
            {NoticeBell && <NoticeBell />}
          </>
        }
      />
      <div className="split-list__tabs">
        <EclipseSegmented<Tab>
          label="Ansicht"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'all', label: 'Gespräche' },
            { value: 'requests', label: requests.length ? `Anfragen · ${requests.length}` : 'Anfragen' },
            { value: 'archive', label: 'Archiv' },
          ]}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={tab === 'archive' ? <Archive size={22} /> : <Inbox size={22} />} title={tab === 'requests' ? 'Keine offenen Anfragen' : tab === 'archive' ? 'Archiv ist leer' : 'Noch keine Gespräche'}>
          {tab === 'all' ? 'Tippe im Chat auf einen Nickname, um eine Nachrichtenanfrage zu senden.' : null}
        </EmptyState>
      ) : (
        <ul className="conv-list">
          {shown.map((c) => (
            <ConvItem key={c.id} c={c} active={c.id === activeId} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ConvItem({ c, active }: { c: Conversation; active: boolean }) {
  const peer = useApp((s) => s.profiles[c.peerId]);
  const last = useApp((s) => {
    const ch = s.channels[dmChannel(c.id)];
    return (ch && ch.ids.length ? ch.byId[ch.ids[ch.ids.length - 1]!] : undefined) ?? c.last;
  });
  const meId = useApp((s) => s.me?.id);
  const incoming = c.state === 'pending' && c.requestedBy !== meId;
  const preview = c.peerTyping
    ? 'schreibt …'
    : incoming
      ? c.requestNote ?? 'Möchte dir schreiben'
      : c.state === 'pending'
        ? 'Anfrage gesendet · wartet'
        : last
          ? `${last.authorId === meId ? 'Du: ' : ''}${last.deleted ? 'Nachricht gelöscht' : last.image ? 'Bild' : last.text}`
          : 'Neues Gespräch';
  return (
    <li>
      <button className={`conv-item ${active ? 'is-active' : ''} ${c.unread ? 'is-unread' : ''}`} onClick={() => navigate(`/private/${c.id}`)} aria-current={active ? 'page' : undefined}>
        <Avatar profile={peer} size={46} presence={peer?.presence} />
        <span className="conv-item__text">
          <span className="conv-item__top">
            <span className="conv-item__nick truncate">{peer?.nick ?? '…'}</span>
            {c.favorite && <Star size={12} className="conv-item__star" fill="currentColor" aria-label="Favorit" />}
            {c.muted && <BellOff size={12} className="conv-item__muted" aria-label="Stumm" />}
            <span className="conv-item__time num">{when(c.lastActivity)}</span>
          </span>
          <span className="conv-item__bottom">
            <span className={`conv-item__preview truncate ${c.peerTyping ? 'is-typing' : ''} ${incoming ? 'is-request' : ''}`}>{preview}</span>
            {c.unread > 0 && !c.muted ? (
              <span className="unread num" aria-label={`${c.unread} ungelesen`}>
                {c.unread}
              </span>
            ) : incoming ? (
              <span className="request-tag">Anfrage</span>
            ) : null}
          </span>
        </span>
      </button>
    </li>
  );
}

function ConversationView({ id }: { id: Id }) {
  const c = useApp((s) => s.conversations[id]);
  const peer = useApp((s) => (c ? s.profiles[c.peerId] : undefined));
  const meId = useApp((s) => s.me?.id);
  const blocked = useApp((s) => (c ? s.blocked.includes(c.peerId) : false));
  const receiveImages = useApp((s) => s.prefs.receiveImages);
  const [menu, setMenu] = useState(false);
  const [play, setPlay] = useState(false);
  const games = useApp((s) => s.features.games) && c?.state === 'accepted' && !blocked;
  const privateImages = useApp((s) => s.features.privateImages);
  const known = !!c;
  const lastSeq = c?.last?.seq;
  useEffect(() => {
    if (!known) return;
    const read = () => !document.hidden && void markConversationRead(id);
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [id, known, c?.unread, lastSeq]);
  // Someone not seen in this session yet: fetch the profile once.
  useEffect(() => {
    if (c && !peer) void loadProfile(c.peerId);
  }, [c, peer]);

  if (!c || !peer) {
    return (
      <EmptyState icon={<PrivateChat size={22} />} title="Gespräch nicht gefunden" action={<Button onClick={() => navigate('/private')}>Zur Übersicht</Button>}>
        Vielleicht wurde es beendet oder gehört zu einem anderen Konto.
      </EmptyState>
    );
  }
  const incoming = c.state === 'pending' && c.requestedBy !== meId;
  const outgoing = c.state === 'pending' && c.requestedBy === meId;
  const footer = blocked || c.state === 'blocked' ? (
    <div className="conv-gate">
      <p>Du hast {peer.nick} blockiert. Ihr könnt euch nicht schreiben.</p>
      <div className="conv-gate__actions">
        <Button variant="secondary" onClick={() => void toggleBlock(peer.id)}>
          Freigeben
        </Button>
      </div>
    </div>
  ) : incoming ? (
    <div className="conv-gate">
      <p className="conv-gate__note">„{c.requestNote ?? 'Möchte dir schreiben.'}“</p>
      <p className="hint">Ein Interesse oder Rank ist keine Zustimmung. Du entscheidest.</p>
      <div className="conv-gate__actions">
        <Button variant="ghost" onClick={() => (toggleBlock(c.peerId), navigate('/private'))} icon={<ShieldBan size={16} />}>
          Blockieren
        </Button>
        <Button variant="secondary" onClick={() => (respondRequest(c.id, false), navigate('/private'))}>
          Ablehnen
        </Button>
        <Button variant="primary" onClick={() => respondRequest(c.id, true)}>
          Annehmen
        </Button>
      </div>
    </div>
  ) : outgoing ? (
    <div className="conv-gate">
      <p>Anfrage gesendet. Sobald {peer.nick} annimmt, könnt ihr schreiben.</p>
    </div>
  ) : c.state !== 'accepted' ? (
    <div className="conv-gate">
      <p>{c.state === 'declined' ? 'Diese Anfrage wurde abgelehnt.' : c.state === 'closed' ? 'Dieses Gespräch ist beendet. Der Verlauf bleibt lesbar.' : 'Der Kontakt wurde beendet. Für ein neues Gespräch braucht es eine neue Anfrage.'}</p>
      {(c.state === 'ended' || (c.state === 'declined' && c.requestedBy !== meId)) && (
        <div className="conv-gate__actions">
          <Button variant="primary" onClick={() => void requestContact(peer.id)}>
            Neue Anfrage senden
          </Button>
        </div>
      )}
    </div>
  ) : undefined;

  const imageOffer =
    c.state === 'accepted' && c.imageOffer && receiveImages && !blocked ? (
      <div className="consent" role="region" aria-label="Bildanfrage">
        <span className="consent__icon" aria-hidden="true">
          <EyeOff size={18} />
        </span>
        <p className="consent__text">
          <strong>{peer.nick} möchte dir ein Bild senden.</strong> Bilder brauchen deine Zustimmung und werden zuerst verdeckt angezeigt.
        </p>
        <div className="consent__actions">
          <Button size="sm" variant="ghost" onClick={() => setImagesAllowed(c.id, false)}>
            Ablehnen
          </Button>
          <Button size="sm" variant="primary" onClick={() => setImagesAllowed(c.id, true)}>
            Erlauben
          </Button>
        </div>
      </div>
    ) : undefined;

  return (
    <>
      <ChatView
        channelId={dmChannel(c.id)}
        kind="direct"
        title={peer.nick}
        onTitle={() => ui.openProfile(peer.id)}
        titleLabel={`Profil von ${peer.nick} öffnen`}
        subtitle={<span className="subline">{c.peerTyping ? <span className="subline__typing">schreibt …</span> : <span className="subline__presence">{PRESENCE_LABEL[peer.presence]}</span>}</span>}
        emblem={<Avatar profile={peer} size={38} presence={peer.presence} />}
        onBack={() => navigate('/private')}
        placeholder={`Nachricht an ${peer.nick}`}
        allowImages={privateImages && c.peerAllowsImages}
        banner={
          <>
            {imageOffer}
            {games && Games && (
              <Suspense fallback={null}>
                <Games conversationId={c.id} open={play} onOpen={() => setPlay(true)} onClose={() => setPlay(false)} />
              </Suspense>
            )}
          </>
        }
        footer={footer}
        emptyLabel={incoming ? 'Nachrichtenanfrage' : 'Schreib die erste Nachricht.'}
        actions={<IconButton label="Gesprächsoptionen" icon={<More size={20} />} onClick={() => setMenu(true)} />}
      />
      <Sheet open={menu} onClose={() => setMenu(false)} title={peer.nick} size="sm">
        <ul className="menu">
          <li>
            <button className="menu__item" onClick={() => (setConversationFlags(c.id, { favorite: !c.favorite }), setMenu(false))}>
              <Star size={18} /> {c.favorite ? 'Kein Favorit mehr' : 'Als Favorit markieren'}
            </button>
          </li>
          <li>
            <button className="menu__item" onClick={() => (setConversationFlags(c.id, { muted: !c.muted }), setMenu(false))}>
              <BellOff size={18} /> {c.muted ? 'Stummschaltung aufheben' : 'Stummschalten'}
            </button>
          </li>
          <li>
            <button
              className="menu__item"
              onClick={() => {
                void setConversationFlags(c.id, { archived: !c.archived });
                setMenu(false);
                if (!c.archived) navigate('/private');
              }}
            >
              {c.archived ? <ArchiveOut size={18} /> : <Archive size={18} />} {c.archived ? 'Aus Archiv holen' : 'Archivieren'}
            </button>
          </li>
          {games && (
            <li>
              <button className="menu__item" onClick={() => (setMenu(false), setPlay(true))}>
                <GamesIcon size={18} aria-hidden="true" /> Zusammen spielen
              </button>
            </li>
          )}
          {c.state === 'accepted' && privateImages && (
            <>
              <li>
                <button
                  className="menu__item"
                  disabled={!receiveImages}
                  onClick={() => (setImagesAllowed(c.id, !c.imagesAllowed), setMenu(false))}
                >
                  <ImageOff size={18} />
                  <span>
                    {c.imagesAllowed ? `Keine Bilder mehr von ${peer.nick}` : `Bilder von ${peer.nick} erlauben`}
                    {!receiveImages && <span className="menu__sub">Bildempfang ist in deinem Profil ausgeschaltet</span>}
                  </span>
                </button>
              </li>
              {!c.peerAllowsImages && (
                <li>
                  <button className="menu__item" disabled={c.imageConsentAsked} onClick={() => (askImageConsent(c.id), setMenu(false))}>
                    <ImagePlus size={18} />
                    <span>
                      {c.imageConsentAsked ? 'Bild-Zustimmung angefragt' : 'Fragen, ob ich Bilder senden darf'}
                      <span className="menu__sub">Senden ist erst nach Zustimmung möglich</span>
                    </span>
                  </button>
                </li>
              )}
            </>
          )}
          <li>
            <button className="menu__item menu__item--danger" onClick={() => (setMenu(false), ui.openReport({ subjectId: peer.id }))}>
              <Flag size={18} /> Melden
            </button>
          </li>
          <li>
            <button className="menu__item menu__item--danger" onClick={() => (setMenu(false), toggleBlock(c.peerId), !blocked && navigate('/private'))}>
              <ShieldBan size={18} /> {blocked ? 'Freigeben' : 'Blockieren'}
            </button>
          </li>
        </ul>
      </Sheet>
    </>
  );
}
