/**
 * ONYVIQ domain model.
 *
 * Invariants (enforced by policies in this folder, and later by the server):
 * - ONYVIQ is for adults (18+) only. Age is a self-declaration at sign-up; it is never presented
 *   as a verified fact. Sign-ups with a stated age under 18 are rejected.
 * - PublicProfile never carries account data (e-mail, birth date, legal name).
 * - Account type, rank, title and role are independent dimensions. Rank and title never grant permissions.
 * - Special roles (moderation, editorial, press, events, venues) require a separate role check,
 *   distinct from the ordinary sign-up.
 * - The demo adapter's policy checks are a UX simulation, not a security boundary.
 */

export type Id = string;
export type IsoTime = string;
/** Epoch milliseconds. */
export type Millis = number;

/** Minimum age for an account. Self-declared, never verified by ONYVIQ itself. */
export const MIN_AGE = 18;

/** Separate check for special roles (not part of the ordinary sign-up). */
export type RoleCheckState = 'none' | 'pending' | 'checked' | 'revoked';
export type AccountType = 'member' | 'team';

/** `offline` is never chosen: it is what others see when a person is away, invisible or hides their status. */
export type PresenceState = 'online' | 'away' | 'dnd' | 'open' | 'invisible' | 'offline';

export type Interest = 'talk' | 'friends' | 'meet' | 'flirt' | 'photos';
export const INTERESTS: Interest[] = ['talk', 'friends', 'meet', 'flirt', 'photos'];

export type Rank = 'member' | 'regular' | 'insider' | 'ambassador' | 'elite' | 'legacy';
export const RANK_ORDER: Rank[] = ['member', 'regular', 'insider', 'ambassador', 'elite', 'legacy'];

export type TitleId =
  | 'early-member'
  | 'pioneer'
  | 'veteran'
  | 'community-hero'
  | 'lounge-legend'
  | 'night-owl'
  | 'original-member'
  | 'top-helper'
  | 'founder';

export type Role =
  | 'member'
  | 'supporter'
  | 'scout'
  | 'host'
  | 'eventmanager'
  | 'reporter'
  | 'journalist'
  | 'photographer'
  | 'factchecker'
  | 'editor'
  | 'locationmanager'
  | 'communitymanager'
  | 'mailagent'
  | 'privacyofficer'
  | 'securityofficer'
  | 'newseditor'
  | 'analyst'
  | 'moderator'
  | 'senior-moderator'
  | 'trustreviewer'
  | 'administrator'
  | 'owner';

export type ScopeKind = 'global' | 'room' | 'region' | 'case' | 'location' | 'area';
export interface Scope {
  kind: ScopeKind;
  /** Undefined = whole kind (e.g. every room). */
  id?: Id;
  /** Protected area a room belongs to. */
  area?: Id;
  /** Content of a room with restricted access: platform-wide roles do not reach it. */
  sealed?: true;
}

export interface PermissionGrant {
  role: Role;
  scope: Scope;
  grantedBy: Id;
  grantedAt: IsoTime;
  /** Probation grants carry a narrower permission set. */
  probation?: boolean;
}

/** Cosmetic, never permission-bearing. */
export interface Cosmetics {
  frame?: 'none' | 'hairline' | 'satin' | 'signature';
  nameAccent?: boolean;
}

/**
 * Demo portrait: id of a synthetic, AI-generated image of a fictional adult (see assets/LICENSES.md).
 * Only ever assigned to labelled fictional demo personas. Real accounts would upload their own image.
 */
export const PORTRAIT_IDS = ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09', 'p10', 'p11', 'p12', 'p13', 'p14', 'p15', 'p16'] as const;
export type PortraitId = (typeof PORTRAIT_IDS)[number];

/** Public projection. Contains only the nickname and information the person released. */
export interface PublicProfile {
  id: Id;
  nick: string;
  presence: PresenceState;
  interests: Interest[];
  interestsVisible: boolean;
  rank?: Rank;
  title?: TitleId;
  /** Chosen title in words. New titles have no id that older apps would know. */
  line?: string;
  /** Up to three badges somebody chose to show. */
  badges?: { id: string; name: string; glyph: string }[];
  /** Only when the person wants it to be seen. */
  level?: number;
  look?: { frame?: string; tint?: string; sheet?: string };
  /** Public team badge: derived server-side from role grants after the separate role check, never user-chosen. */
  teamBadge?: 'moderator' | 'host' | 'editor' | 'press' | 'support' | 'team';
  bio?: string;
  hue: number;
  cosmetics?: Cosmetics;
  /** Fictional demo persona with a synthetic portrait; undefined = monogram. */
  portrait?: PortraitId;
  /** Pseudonym inside a protected area: no profile behind it, no contact through it. */
  alias?: true;
  /** True only for fictional demo personas. Real accounts never carry it. */
  demo?: true;
}

/**
 * Private account data from the sign-up. Never mapped into public DTOs, never shown publicly.
 * In the GitHub Pages demo none of these fields is stored or sent: sign-up is a local simulation.
 */
export interface PrivateAccount {
  id: Id;
  firstName: string;
  lastName: string;
  email: string;
  /** Self-declared. Used once to reject sign-ups under 18; not a verified fact. */
  birthDate: string;
  /** Explicit confirmation of being of age, with timestamp. */
  adultConfirmedAt: IsoTime;
  termsAcceptedAt: IsoTime;
  type: AccountType;
  grants: PermissionGrant[];
  /** Separate check for special roles only. */
  roleCheck: RoleCheckState;
}

export type ChannelKind = 'room' | 'direct';
export type RoomCategory = 'global' | 'lounge' | 'topic';
export type RoomStatus = 'active' | 'closed' | 'archived';

export interface RoomPolicy {
  /** Seconds between messages per member; 0 = off. */
  slowModeSeconds: number;
  maxLength: number;
  textOnly: true;
}

/**
 * open: everybody reads, members write. moderated: the same, with named moderators and rules to accept.
 * invite: listed, readable by invitation. private: not even listed. protected: readable after an individual
 * decision. verified: readable with the required proofs. event: open for a limited time.
 */
export type RoomKind = 'open' | 'moderated' | 'invite' | 'private' | 'protected' | 'verified' | 'event';
/** What a room can require. Each is established on its own; none implies another. */
export type Requirement = 'email' | 'adult' | 'identity';
export type RoomNotify = 'all' | 'mentions' | 'none';

export interface RoomGate {
  read: boolean;
  /** Proofs this person lacks. */
  missing: Requirement[];
  request?: { status: 'open' | 'rejected'; at: Millis; reason?: string };
}

export interface Room {
  id: Id;
  slug: string;
  name: string;
  description: string;
  category: RoomCategory;
  status: RoomStatus;
  policy: RoomPolicy;
  /** Visual identity, a hue in degrees for the room's emblem. */
  hue: number;
  glyph: string;
  /** Order in the list, set by the administration. */
  position?: number;
  hostId?: Id;
  moderatorIds: Id[];
  rules: string[];
  announcement?: string;
  /** Writing requires membership (never needed for Global). */
  joined?: boolean;
  /** Absent = open. */
  kind?: RoomKind;
  topicId?: Id;
  areaId?: Id;
  requires?: Requirement[];
  /** Rules have to be accepted before joining. */
  consent?: boolean;
  opensAt?: Millis;
  closesAt?: Millis;
  /** Only present when this person cannot read here (yet). */
  gate?: RoomGate;
  notify?: RoomNotify;
  createdAt?: Millis;
  /** The pseudonym this person writes under in a protected area. */
  self?: { id: Id; nick: string; on: boolean };
  /** False = the settings for the protected area are still open; no writing until then. */
  settled?: false;
}

/** A theme world (no parent) or a topic inside it. */
export interface Topic {
  id: Id;
  parentId?: Id;
  areaId?: Id;
  name: string;
  description: string;
  glyph: string;
  hue: number;
  position: number;
  sensitive?: boolean;
}

export type ReactionKind = 'like' | 'sympathy' | 'funny' | 'helpful' | 'respect';
export const REACTIONS: { kind: ReactionKind; emoji: string; label: string }[] = [
  { kind: 'like', emoji: '👍', label: 'Gefällt mir' },
  { kind: 'sympathy', emoji: '🤍', label: 'Sympathisch' },
  { kind: 'funny', emoji: '😄', label: 'Lustig' },
  { kind: 'helpful', emoji: '💡', label: 'Hilfreich' },
  { kind: 'respect', emoji: '🙏', label: 'Respekt' },
];

export type DeliveryState = 'pending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface ReplyRef {
  messageId: Id;
  authorId: Id;
  /** Bounded excerpt captured at reply time. */
  excerpt: string;
}

export interface MessageImage {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** Uploaded file this image refers to, before it is sent. */
  mediaId?: Id;
}

export interface Message {
  id: Id;
  /** Idempotency key generated by the client. Retries reuse it. */
  clientId?: Id;
  channelId: Id;
  kind: 'user' | 'system';
  authorId: Id;
  text: string;
  createdAt: Millis;
  editedAt?: Millis;
  deleted?: 'author' | 'moderation';
  replyTo?: ReplyRef;
  mentions: Id[];
  reactions: Partial<Record<ReactionKind, Id[]>>;
  delivery?: DeliveryState;
  /** Only in private conversations after the recipient's consent. Never in Global or rooms. */
  image?: MessageImage;
  /** Own message written under a pseudonym: the name others see. */
  alias?: string;
  /** Why the server refused it (delivery `failed`). */
  failReason?: string;
  /** Monotonic sequence number within the channel (deterministic order). */
  seq: number;
  /** Server change counter of the channel at the last change of this message. */
  rev?: number;
}

/**
 * `ended`: closed after a block was lifted or an account was deleted. A new request is possible.
 * `closed`: the other person ended contact; the history stays readable so it can still be reported.
 */
export type RequestState = 'pending' | 'accepted' | 'declined' | 'blocked' | 'ended' | 'closed';

export interface Conversation {
  id: Id;
  peerId: Id;
  state: RequestState;
  /** Who sent the request. */
  requestedBy: Id;
  requestNote?: string;
  favorite: boolean;
  archived: boolean;
  muted: boolean;
  /** The viewer's separate consent to receive images from this person. Off by default. */
  imagesAllowed: boolean;
  /** The peer's consent to receive images from the viewer (simulated in the demo). */
  peerAllowsImages: boolean;
  /** The peer wants to send an image and waits for the viewer's consent. */
  imageOffer?: boolean;
  /** The viewer asked the peer for consent to send images. */
  imageConsentAsked?: boolean;
  unread: number;
  /** Newest message, known even before the conversation is opened. */
  last?: Message;
  /** The peer has read up to this sequence number. Only when both share read receipts. */
  peerReadSeq?: number;
  peerTyping: boolean;
  createdAt: Millis;
  lastActivity: Millis;
}

export type ReportCategory = 'spam' | 'harassment' | 'unwanted-contact' | 'unwanted-images' | 'minor' | 'fraud' | 'sexual' | 'privacy' | 'other';
export const REPORT_CATEGORIES: { id: ReportCategory; label: string }[] = [
  { id: 'spam', label: 'Spam' },
  { id: 'harassment', label: 'Belästigung' },
  { id: 'unwanted-contact', label: 'Unerwünschte Kontaktaufnahme' },
  { id: 'unwanted-images', label: 'Unerwünschte Bilder' },
  { id: 'minor', label: 'Mutmaßlich minderjährig' },
  { id: 'fraud', label: 'Betrug' },
  { id: 'sexual', label: 'Sexualisierte Inhalte / Missbrauch' },
  { id: 'privacy', label: 'Datenschutzverletzung' },
  { id: 'other', label: 'Sonstiges' },
];

export type CaseStatus = 'open' | 'assigned' | 'review' | 'escalated' | 'resolved';
export type CasePriority = 'low' | 'normal' | 'high' | 'critical';
export type ModerationActionKind = 'none' | 'warn' | 'remove-message' | 'timeout' | 'room-ban' | 'restrict' | 'suspend';

export interface ModerationCase {
  id: Id;
  category: ReportCategory;
  priority: CasePriority;
  status: CaseStatus;
  reporterId: Id;
  subjectId: Id;
  messageId?: Id;
  channelId?: Id;
  /** Minimal context: the reported message only, never the full private history. */
  excerpt?: string;
  /** Something other than a message: an event, a listing or a traffic report. */
  object?: { type: 'event' | 'listing' | 'traffic'; id: Id };
  note?: string;
  assigneeId?: Id;
  action?: ModerationActionKind;
  reason?: string;
  createdAt: Millis;
  /** The signed-in team member is involved and must not decide (conflict of interest). */
  conflict?: boolean;
  /** From a protected room: only its own moderators see the content and decide. */
  sealed?: boolean;
  timeline: { at: Millis; actorId: Id; text: string }[];
}

export interface AuditEvent {
  id: Id;
  at: IsoTime;
  actorId: Id;
  actorRoles: Role[];
  permission: string;
  scope: Scope;
  action: string;
  objectType: string;
  objectId: Id;
  caseId?: Id;
  reason?: string;
  outcome: 'success' | 'denied' | 'error';
  /** Minimal diff, never secrets or full private messages. */
  diff?: { field: string; before?: string; after?: string }[];
  /** True only for local demo entries. */
  simulated?: true;
}

export type Density = 'classic' | 'compact' | 'comfort';
/** Three premium themes, each with its own materials and light (ECLIPSE design language). */
export type ThemeId = 'obsidian' | 'saphir' | 'platin';
export type MotionPref = 'system' | 'reduced' | 'full';
export type EnterBehaviour = 'auto' | 'send' | 'newline';
/**
 * Effect level. calm (“Ruhig”): full materials and static light, no ambient motion.
 * vivid (“Lebendig”): adds micro-animations, light movement and interaction responses.
 * System-wide reduced motion overrides both.
 */
export type FxLevel = 'calm' | 'vivid';

export interface UserPreferences {
  theme: ThemeId;
  density: Density;
  fontScale: number;
  motion: MotionPref;
  fx: FxLevel;
  sound: boolean;
  haptics: boolean;
  enter: EnterBehaviour;
  reduceOthersCosmetics: boolean;
  readReceipts: boolean;
  showPresence: boolean;
  /** Contact requests: everyone, only people with a shared interest, or nobody (fully off). */
  allowRequests: 'everyone' | 'shared-interest' | 'nobody';
  /** Receiving images in private conversations at all. Off = no image can be sent to you. */
  receiveImages: boolean;
  notifyMentions: boolean;
  notifyPrivate: boolean;
  notifyRequests: boolean;
  quietHours: boolean;
  /** Reminders and changes of events. */
  notifyEvents: boolean;
  /** Confirmed traffic reports of the own region. Off by default. */
  notifyTraffic: boolean;
  /** Level, rank and awards. */
  notifyProgress: boolean;
  /** Which screen the app opens with. */
  startAtMine: boolean;
  /** Mail when the team answers a request. */
  mailTickets: boolean;
  /** At most one mail a day when something is waiting. */
  mailDigest: boolean;
  /** Counted in the statistics, without a name. */
  statistics: boolean;
}

export interface SavedMessage {
  messageId: Id;
  channelId: Id;
  authorNick: string;
  text: string;
  savedAt: Millis;
}

export type SanctionKind = 'warn' | 'removal' | 'timeout' | 'room-ban' | 'restrict' | 'suspend';
export interface Sanction {
  id: Id;
  kind: SanctionKind;
  roomId?: Id;
  reason: string;
  createdAt: Millis;
  expiresAt?: Millis;
  revokedAt?: Millis;
  appeal?: { status: 'open' | 'upheld' | 'overturned'; text: string; answer?: string };
}

export interface CommunityEvent {
  id: Id;
  title: string;
  description: string;
  roomId: Id;
  hostNick: string;
  startsAt: Millis;
  endsAt?: Millis;
}

/** A small game for two inside a private conversation (module `games`). */
export interface GameMatch {
  id: Id;
  conversationId: Id;
  game: 'four' | 'three';
  /** Begins. */
  playerA: Id;
  playerB: Id;
  status: 'invited' | 'active' | 'finished' | 'declined' | 'cancelled';
  moves: number[];
  winnerId?: Id;
  updatedAt: Millis;
}

export type NoticeKind = 'mention' | 'reply' | 'report' | 'proposal' | 'appeal' | 'sanction' | 'security' | 'rank' | 'event' | 'game' | 'role' | 'room' | 'access' | 'ticket' | 'wish' | 'news' | 'traffic' | 'market';
/** Something that concerns this person and waits until they look. */
export interface Notice {
  id: number;
  kind: NoticeKind;
  actorId?: Id;
  text: string;
  /** Where it leads inside the app. */
  url?: string;
  channelId?: Id;
  messageId?: Id;
  at: Millis;
  seen: boolean;
}
