import { circle, gem, icon, ring } from './make';

export type { Icon, IconProps } from './make';

/** What the start of the app needs. Everything else is in `more.ts` and loads with the screen that shows it. */

/* ------------------------------------------------- areas, with their light */
/** One horizon for everybody. */
export const GlobalChat = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M3.9 14.6 9 11.4h6l5.1 3.2M7.4 18h9.2`, { light: gem(18.6, 5.6, 1.9) });
/** One gate behind the other. */
export const RoomsIcon = /* @__PURE__ */ icon('M4.8 20.4V9.2L8.8 4.4h6.4l4 4.8v11.2M9 20.4v-7.6l1.8-2.2h2.4l1.8 2.2v7.6M2.8 20.4h18.4', { light: gem(12, 15.4, 1.4) });
/** The own horizon: a day that begins. */
export const MineIcon = /* @__PURE__ */ icon('M3 16.4h18M6.4 16.2a5.6 5.6 0 0 1 11.2 0M4.4 9.4l1.9 1.6M19.6 9.4 17.7 11M7.6 20.2h8.8', { light: gem(12, 5, 2) });
export const PrivateChat = /* @__PURE__ */ icon('M3.6 4.6h13.6l3.2 3.2V17h-8.8l-4.4 3.8V17H3.6Z', { light: gem(12, 10.8, 1.7) });
export const ProfileIcon = /* @__PURE__ */ icon(`${ring(12, 8.2, 4.1)}M4.4 20.4v-2.2l3.4-3.4h8.4l3.4 3.4v2.2`);
export const SafeZoneIcon = /* @__PURE__ */ icon('M12 2.8 19.6 6v6.2l-3 5.2-4.6 3.8-4.6-3.8-3-5.2V6ZM7.8 13.4l2.6-2.2h3.2l2.6 2.2', { light: gem(12, 7.6, 1.6) });
export const TrafficIcon = /* @__PURE__ */ icon('M8.8 3.8 4 20.2M15.2 3.8 20 20.2M12 9.4v3.2M12 16.4v3.8', { light: gem(12, 5, 1.6) });
export const EventsIcon = /* @__PURE__ */ icon('M3.8 5.8h13.4l3 3v11.6H3.8ZM3.8 10.6h16.4M8 3.4v3.4M15 3.4v3.4', { light: gem(15.4, 15.4, 1.9) });
export const MarketIcon = /* @__PURE__ */ icon('M3.4 9.6 6 4.2h12l2.6 5.4-2.2 2.2-2.1-2.2-2.1 2.2L12 9.6l-2.2 2.2-2.1-2.2-2.1 2.2ZM5.2 14v6.4h13.6V14', { light: gem(12, 16.4, 1.6) });
/** A voice with two calm eyes, cut like the brand. */
export const ModBotIcon = /* @__PURE__ */ icon('M8 3.6h8l4.6 4.6v6L16 18.8h-3.4L9 21.6v-2.8H8l-4.6-4.6v-6Z', { light: gem(9, 11.2, 1.6) + gem(15, 11.2, 1.6) });
/** Seats around a table. */
export const CouncilIcon = /* @__PURE__ */ icon('M12 7.8l7 4.6-7 4.6-7-4.6Z', { fill: gem(4.6, 6.8, 1.6) + gem(19.4, 6.8, 1.6) + gem(4.6, 18, 1.6) + gem(19.4, 18, 1.6) + gem(12, 20.8, 1.5), light: gem(12, 4, 1.9) });
export const SignalIcon = /* @__PURE__ */ icon('M12 14.4v6M8.6 20.4h6.8M7.6 15.6l-2.2-4.2 2.2-4.2M16.4 15.6l2.2-4.2-2.2-4.2M4.6 18 1.8 11.4 4.6 4.8M19.4 18l2.8-6.6-2.8-6.6', { light: gem(12, 11.4, 1.8) });
export const PulseIcon = /* @__PURE__ */ icon('M2.8 12.4h4.4l2.6-7 4 13.6 2.6-6.6h4.8', { light: gem(17.6, 6, 1.6) });

/* ----------------------------------------------------------------- arrows */
export const ChevronLeft = /* @__PURE__ */ icon('M14.6 5 8 12l6.6 7');
export const ChevronRight = /* @__PURE__ */ icon('M9.4 5 16 12l-6.6 7');
export const ArrowDown = /* @__PURE__ */ icon('M12 4v15M6 13.2l6 6 6-6');
export const Reply = /* @__PURE__ */ icon('M9.4 5 4 10.4l5.4 5.4M4.6 10.4H15l4.8 4.4v4.6');
export const Refresh = /* @__PURE__ */ icon('M5 13.4a7.2 7.2 0 1 0 2.6-7L4.6 9.2M4.6 4.4v4.8h4.8');

/* ------------------------------------------------------------------ tools */
export const X = /* @__PURE__ */ icon('M6.2 6.2l11.6 11.6M17.8 6.2 6.2 17.8');
export const Check = /* @__PURE__ */ icon('M4.8 12.8l4.8 5L19.2 6.6');
export const CheckTwice = /* @__PURE__ */ icon('M2.8 12.8 7 17.2l7.8-9.4M12 16.4l.8.8L21.2 7.8');
export const More = /* @__PURE__ */ icon('', { fill: gem(5, 12, 2) + gem(12, 12, 2) + gem(19, 12, 2) });
export const Search = /* @__PURE__ */ icon(`${ring(10.4, 10.4, 6.6)}M15.4 15.4l5 5`);
export const Filter = /* @__PURE__ */ icon('M3.6 5h16.8L14 12.8v6l-4 2v-8Z');
export const Pencil = /* @__PURE__ */ icon('M4.4 19.6l1.2-4.8L15.8 4.6l3.6 3.6L9.2 18.4ZM13.2 7.2l3.6 3.6');
export const Play = /* @__PURE__ */ icon('M7.4 4.6 19.2 12 7.4 19.4Z');
export const Pause = /* @__PURE__ */ icon('M8.4 5v14M15.6 5v14');

/* ----------------------------------------------------------------- people */
export const AtSign = /* @__PURE__ */ icon(`${circle(12, 12, 3.6)}M15.6 8.6v4.6l1.6 1.8 2-.6 1.4-2.4a8.6 8.6 0 1 0-3.4 6.8`);
export const Smile = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M8 14l2.2 2h3.6l2.2-2`, { fill: gem(9.2, 10, 1.2) + gem(14.8, 10, 1.2) });
export const SmilePlus = /* @__PURE__ */ icon(`${ring(11, 13, 7.8, -6, -78)}M7.4 14.8l2 1.8h3.2l2-1.8M18.4 2.8v6M15.4 5.8h6`, { fill: gem(8.4, 11.2, 1.1) + gem(13.4, 11.2, 1.1) });

/* ----------------------------------------------------------------- safety */
export const Eye = /* @__PURE__ */ icon('M2.8 12 7.4 7.2h9.2L21.2 12l-4.6 4.8H7.4Z', { fill: gem(12, 12, 2.4) });

/* ----------------------------------------------------------------- states */
export const Info = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M12 11.2v5`, { fill: gem(12, 7.8, 1.3) });
export const Alert = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M12 7.4v5.4`, { fill: gem(12, 16.2, 1.3) });
export const Done = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M8 12.2l2.8 2.8 5.4-6`);
export const Clock = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M12 7.2V12l3.4 2`);
export const Timer = /* @__PURE__ */ icon(`${ring(12, 13.2, 7.4)}M12 9.2v4M9.6 3h4.8`);
export const WifiOff = /* @__PURE__ */ icon('M3 9.4l3.4-2.2M11 6.2h5l5 3.2M6.2 13.4l3-2M14.8 11.4l3 2M4.4 4.4l15.2 15.2', { fill: gem(12, 17, 1.6) });

/* ---------------------------------------------------------- things, places */
const BELL = 'M6.2 16.6v-6L9 6h6l2.8 4.6v6l1.8 1.8H4.4ZM12 5.8V3.6';
export const Bell = /* @__PURE__ */ icon(BELL, { fill: gem(12, 21, 1.3) });
export const ImagePlus = /* @__PURE__ */ icon('M13.4 4.4H4v15.2h15.4V11M4.2 16.6l4.4-5 4 4 2.4-2.4 4.2 4.2M18.2 2.8v6.4M15 6h6.4');
export const Book = /* @__PURE__ */ icon('M12 6.6 9.4 4.4h-6v14h6L12 20.6l2.6-2.2h6v-14h-6ZM12 6.8v13.4');
