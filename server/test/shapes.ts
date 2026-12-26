import type * as D from '../../src/domain/desk';
import type { list as advice } from '../src/advice';
import type { list as exportList } from '../src/exports';
import type { insights, Operation } from '../src/insights';
import type { deskFigures, overview, thread, threads } from '../src/mailroom';
import type { announcements, list as letters } from '../src/newsletter';
import type { mailFigures, mailLog } from '../src/outbox';
import type { detail, figures, queue } from '../src/support';
import type { all } from '../src/wishes';

/** What the server returns has to fit what the Council reads. Only checked by the compiler. */
type From<F extends (...a: never[]) => Promise<unknown>> = Awaited<ReturnType<F>>;
type Fits<A extends B, B> = [A, B];

export type Checked = [
  Fits<From<typeof overview>, D.MailOverview>,
  Fits<From<typeof threads>['items'], D.MailThread[]>,
  Fits<From<typeof thread>, D.MailThreadDetail>,
  Fits<From<typeof mailFigures>, D.MailFigures>,
  Fits<From<typeof mailLog>, D.MailLogRow[]>,
  Fits<{ boxes: From<typeof deskFigures> }, D.BoxFigures>,
  Fits<From<typeof queue>['items'], D.DeskTicket[]>,
  Fits<From<typeof detail>, D.DeskTicketDetail>,
  Fits<From<typeof figures>, D.TicketFigures>,
  Fits<From<typeof all>['items'], D.DeskWish[]>,
  Fits<From<typeof letters>, D.LetterList>,
  Fits<From<typeof announcements>, D.Announcement[]>,
  Fits<From<typeof insights>, D.Insights>,
  Fits<From<typeof advice>, D.AdviceRow[]>,
  Fits<From<typeof exportList>, D.ExportList>,
  Fits<Operation & { manage: boolean }, D.OperationView>,
];
