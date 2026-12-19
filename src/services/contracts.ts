import type {
  AuditEvent,
  Conversation,
  Id,
  Message,
  MessageImage,
  ModerationCase,
  PublicProfile,
  ReactionKind,
  ReportCategory,
  Room,
} from '../domain/types';
import type { SignalItem } from '../domain/signal';

/**
 * Service contracts. The UI talks to these, never to a concrete backend.
 * Implementations: `adapters/demo` (local simulation, today) and `adapters/api` (future, not available).
 * Every method of a real implementation must be authorised server-side; the client is never trusted.
 */

export interface Page<T> {
  items: T[];
  /** Opaque cursor for the next older page, undefined when history is exhausted. */
  before?: string;
}

export interface SendMessageInput {
  channelId: Id;
  clientId: Id;
  text: string;
  replyToId?: Id;
  image?: MessageImage;
}

export interface ChatService {
  /** Bounded subscription: one room at a time plus the user's direct conversations. */
  subscribe(channelId: Id, onEvent: (e: ChatEvent) => void): () => void;
  history(channelId: Id, before?: string, limit?: number): Promise<Page<Message>>;
  /** Idempotent on clientId. */
  send(input: SendMessageInput): Promise<Message>;
  edit(messageId: Id, text: string): Promise<Message>;
  remove(messageId: Id): Promise<void>;
  react(messageId: Id, kind: ReactionKind, on: boolean): Promise<void>;
  search(channelId: Id, query: string): Promise<Message[]>;
}

export type ChatEvent =
  | { type: 'message'; message: Message }
  | { type: 'update'; message: Message }
  | { type: 'typing'; channelId: Id; userIds: Id[] }
  | { type: 'presence'; profile: PublicProfile };

export interface DirectService {
  inbox(): Promise<Conversation[]>;
  request(peerId: Id, note?: string): Promise<Conversation>;
  respond(conversationId: Id, decision: 'accept' | 'decline' | 'block'): Promise<Conversation>;
  markRead(conversationId: Id): Promise<void>;
}

export interface ProfileService {
  get(id: Id): Promise<PublicProfile | null>;
  /** Only public profile fields (nickname and what the person released). Never registration data. */
  search(query: string): Promise<PublicProfile[]>;
}

export interface RoomService {
  list(): Promise<Room[]>;
  propose(input: { name: string; description: string }): Promise<{ id: Id; state: 'submitted' }>;
}

export interface ModerationService {
  report(input: { category: ReportCategory; subjectId: Id; messageId?: Id; note?: string }): Promise<ModerationCase>;
  block(userId: Id): Promise<void>;
  mute(userId: Id): Promise<void>;
}

export interface AuditService {
  list(filter: Partial<Pick<AuditEvent, 'actorId' | 'action' | 'objectType' | 'outcome'>>): Promise<AuditEvent[]>;
}

/** ONYVIQ Signal (prepared, not implemented in v0.5; see domain/signal.ts for the rules). */
export interface SignalService {
  /** Published items only; fictional demo items carry `fictional: true` and their label. */
  list(input: { region?: string; cursor?: string }): Promise<Page<SignalItem>>;
  get(id: Id): Promise<SignalItem | null>;
}
