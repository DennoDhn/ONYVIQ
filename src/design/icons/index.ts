import { circle, gem, icon, ring } from './make';

export type { Icon, IconProps } from './make';

/* ------------------------------------------------- areas, with their light */

/** One horizon for everybody. */
export const GlobalChat = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M3.9 14.6 9 11.4h6l5.1 3.2M7.4 18h9.2`, { light: gem(18.6, 5.6, 1.9) });
/** One gate behind the other. */
export const RoomsIcon = /* @__PURE__ */ icon('M4.8 20.4V9.2L8.8 4.4h6.4l4 4.8v11.2M9 20.4v-7.6l1.8-2.2h2.4l1.8 2.2v7.6M2.8 20.4h18.4', { light: gem(12, 15.4, 1.4) });
export const Worlds = /* @__PURE__ */ icon(`${ring(9.6, 14, 6.2, 0, -40)}M12.2 4.6a6.2 6.2 0 0 1 6.3 10M3.6 15.6l4-2.4h4l4 2.4`, { light: gem(17.6, 5.2, 1.9) });
/** The own horizon: a day that begins. */
export const MineIcon = /* @__PURE__ */ icon('M3 16.4h18M6.4 16.2a5.6 5.6 0 0 1 11.2 0M4.4 9.4l1.9 1.6M19.6 9.4 17.7 11M7.6 20.2h8.8', { light: gem(12, 5, 2) });
export const PrivateChat = /* @__PURE__ */ icon('M3.6 4.6h13.6l3.2 3.2V17h-8.8l-4.4 3.8V17H3.6Z', { light: gem(12, 10.8, 1.7) });
export const ProfileIcon = /* @__PURE__ */ icon(`${ring(12, 8.2, 4.1)}M4.4 20.4v-2.2l3.4-3.4h8.4l3.4 3.4v2.2`);
export const SafeZoneIcon = /* @__PURE__ */ icon('M12 2.8 19.6 6v6.2l-3 5.2-4.6 3.8-4.6-3.8-3-5.2V6ZM7.8 13.4l2.6-2.2h3.2l2.6 2.2', { light: gem(12, 7.6, 1.6) });
export const TrafficIcon = /* @__PURE__ */ icon('M8.8 3.8 4 20.2M15.2 3.8 20 20.2M12 9.4v3.2M12 16.4v3.8', { light: gem(12, 5, 1.6) });
export const EventsIcon = /* @__PURE__ */ icon('M3.8 5.8h13.4l3 3v11.6H3.8ZM3.8 10.6h16.4M8 3.4v3.4M15 3.4v3.4', { light: gem(15.4, 15.4, 1.9) });
export const MarketIcon = /* @__PURE__ */ icon('M3.4 9.6 6 4.2h12l2.6 5.4-2.2 2.2-2.1-2.2-2.1 2.2L12 9.6l-2.2 2.2-2.1-2.2-2.1 2.2ZM5.2 14v6.4h13.6V14', { light: gem(12, 16.4, 1.6) });
export const AdsIcon = /* @__PURE__ */ icon('M3.6 9.6v4.8h3.6l9 4.4V5.2l-9 4.4ZM8 14.8l1.4 5.4h2.8L11 16.2', { light: gem(20, 12, 1.6) });
export const GamesIcon = /* @__PURE__ */ icon('M7 6.8h10l3.8 5.2-1.6 6.8h-2.6l-2.8-3.4h-3.6l-2.8 3.4H4.8L3.2 12ZM8.6 9.6v3.6M6.8 11.4h3.6', { light: gem(15.8, 11.4, 1.6) });
/** A voice with two calm eyes, cut like the brand. */
export const ModBotIcon = /* @__PURE__ */ icon('M8 3.6h8l4.6 4.6v6L16 18.8h-3.4L9 21.6v-2.8H8l-4.6-4.6v-6Z', { light: gem(9, 11.2, 1.6) + gem(15, 11.2, 1.6) });
/** Seats around a table. */
export const CouncilIcon = /* @__PURE__ */ icon('M12 7.8l7 4.6-7 4.6-7-4.6Z', { fill: gem(4.6, 6.8, 1.6) + gem(19.4, 6.8, 1.6) + gem(4.6, 18, 1.6) + gem(19.4, 18, 1.6) + gem(12, 20.8, 1.5), light: gem(12, 4, 1.9) });
export const SignalIcon = /* @__PURE__ */ icon('M12 14.4v6M8.6 20.4h6.8M7.6 15.6l-2.2-4.2 2.2-4.2M16.4 15.6l2.2-4.2-2.2-4.2M4.6 18 1.8 11.4 4.6 4.8M19.4 18l2.8-6.6-2.8-6.6', { light: gem(12, 11.4, 1.8) });
export const RankIcon = /* @__PURE__ */ icon('M4.8 14.4 12 8.6l7.2 5.8M4.8 19.8 12 14l7.2 5.8', { light: gem(12, 4.2, 1.8) });
export const AwardIcon = /* @__PURE__ */ icon('M8.8 3h6.4l4 4v5.2l-4 4H8.8l-4-4V7ZM8.4 16.4v4.8l3.6-2 3.6 2v-4.8', { light: gem(12, 9.6, 2.2) });
export const PulseIcon = /* @__PURE__ */ icon('M2.8 12.4h4.4l2.6-7 4 13.6 2.6-6.6h4.8', { light: gem(17.6, 6, 1.6) });
export const CompassIcon = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M15.8 8.2l-2.4 5.2-5.2 2.4 2.4-5.2Z`, { light: gem(18.6, 5.6, 1.7) });
export const IdeaIcon = /* @__PURE__ */ icon('M9 17.2v-2.4L6.2 11V7.6l3.2-3.8h5.2l3.2 3.8V11L15 14.8v2.4ZM9.8 20.6h4.4', { light: gem(12, 9.4, 1.8) });
export const SupportIcon = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}${circle(12, 12, 3.4)}M5.9 5.9l3.6 3.6M5.9 18.1l3.6-3.6M18.1 18.1l-3.6-3.6`, { light: gem(18, 6, 1.7) });
export const QuietIcon = /* @__PURE__ */ icon('M13.4 3.8A8.4 8.4 0 1 0 20.2 15 7.4 7.4 0 0 1 13.4 3.8Z', { light: gem(18, 6.4, 1.8) });
export const NewsIcon = /* @__PURE__ */ icon('M3.6 4.4h13.2v15.2H3.6ZM16.8 8.8h3.6v8.4l-2.4 2.4H16M6.8 8.4h6.8M6.8 15.6h4', { light: gem(8, 12, 1.4) });
export const BugIcon = /* @__PURE__ */ icon('M8 9.6h8v6.8l-4 4-4-4ZM9.4 9.6V7.4L12 5l2.6 2.4v2.2M8 12.2H4.2M8 15.4 4.8 18M16 12.2h3.8M16 15.4l3.2 2.6', { light: gem(12, 14, 1.4) });
export const TransitIcon = /* @__PURE__ */ icon('M7.4 3.6h9.2L18.4 6v10.4H5.6V6ZM5.6 10.8h12.8M8.4 16.8 6.6 20.4M15.6 16.8l1.8 3.6', { light: gem(9.2, 13.6, 1.1) + gem(14.8, 13.6, 1.1) });
export const RoadworksIcon = /* @__PURE__ */ icon('M3.6 7.6h16.8v6.4H3.6ZM7 14.2v6.2M17 14.2v6.2M7 14l4-6.2M13 14l4-6.2', { light: gem(12, 4, 1.4) });

/* ----------------------------------------------------------------- arrows */

export const ChevronLeft = /* @__PURE__ */ icon('M14.6 5 8 12l6.6 7');
export const ChevronRight = /* @__PURE__ */ icon('M9.4 5 16 12l-6.6 7');
export const ArrowRight = /* @__PURE__ */ icon('M4 12h15M13.2 6l6 6-6 6');
export const ArrowDown = /* @__PURE__ */ icon('M12 4v15M6 13.2l6 6 6-6');
export const ArrowUp = /* @__PURE__ */ icon('M12 20V5M6 10.8l6-6 6 6');
export const Vote = /* @__PURE__ */ icon('M12 4l7.4 8H15v7.4H9V12H4.6Z');
export const Reply = /* @__PURE__ */ icon('M9.4 5 4 10.4l5.4 5.4M4.6 10.4H15l4.8 4.4v4.6');
export const Forth = /* @__PURE__ */ icon('M14.6 5 20 10.4l-5.4 5.4M19.4 10.4H9l-4.8 4.4v4.6');
export const Refresh = /* @__PURE__ */ icon('M5 13.4a7.2 7.2 0 1 0 2.6-7L4.6 9.2M4.6 4.4v4.8h4.8');
export const Download = /* @__PURE__ */ icon('M12 3.8v11M7 10.2l5 5 5-5M4.4 16.4V20h15.2v-3.6');
export const ShareOut = /* @__PURE__ */ icon('M12 14.8V3.6M8 7.2l4-4 4 4M7.8 10.4H5.4v10h13.2v-10h-2.4');
export const ExternalLink = /* @__PURE__ */ icon('M13.4 4.4h6.2v6.2M19 5l-8.8 8.8M17.4 14v5.6H4.4v-13H10');
export const LogOut = /* @__PURE__ */ icon('M10.4 4H5v16h5.4M14.6 7.4 19.2 12l-4.6 4.6M9.6 12h9');
export const LogIn = /* @__PURE__ */ icon('M13.6 4H19v16h-5.4M9.6 7.4l4.6 4.6-4.6 4.6M4.4 12h9.2');

/* ------------------------------------------------------------------ tools */

export const X = /* @__PURE__ */ icon('M6.2 6.2l11.6 11.6M17.8 6.2 6.2 17.8');
export const Check = /* @__PURE__ */ icon('M4.8 12.8l4.8 5L19.2 6.6');
export const CheckTwice = /* @__PURE__ */ icon('M2.8 12.8 7 17.2l7.8-9.4M12 16.4l.8.8L21.2 7.8');
export const Plus = /* @__PURE__ */ icon('M12 5v14M5 12h14');
export const Minus = /* @__PURE__ */ icon('M5 12h14');
export const More = /* @__PURE__ */ icon('', { fill: gem(5, 12, 2) + gem(12, 12, 2) + gem(19, 12, 2) });
export const MoreVertical = /* @__PURE__ */ icon('', { fill: gem(12, 5, 2) + gem(12, 12, 2) + gem(12, 19, 2) });
export const Grip = /* @__PURE__ */ icon('', { fill: gem(9, 6, 1.4) + gem(15, 6, 1.4) + gem(9, 12, 1.4) + gem(15, 12, 1.4) + gem(9, 18, 1.4) + gem(15, 18, 1.4) });
export const Search = /* @__PURE__ */ icon(`${ring(10.4, 10.4, 6.6)}M15.4 15.4l5 5`);
export const Filter = /* @__PURE__ */ icon('M3.6 5h16.8L14 12.8v6l-4 2v-8Z');
export const Sliders = /* @__PURE__ */ icon('M3.8 8h8.4M17.4 8h2.8M3.8 16h2.8M11.8 16h8.4M14.8 5.4 17.4 8l-2.6 2.6L12.2 8ZM9.2 13.4l2.6 2.6-2.6 2.6L6.6 16Z');
export const Trash = /* @__PURE__ */ icon('M4.4 6.6h15.2M9 6.4V3.8h6v2.6M6.4 6.8l1 13.4h9.2l1-13.4M10.4 10.8v5.4M13.6 10.8v5.4');
export const Pencil = /* @__PURE__ */ icon('M4.4 19.6l1.2-4.8L15.8 4.6l3.6 3.6L9.2 18.4ZM13.2 7.2l3.6 3.6');
export const PenLine = /* @__PURE__ */ icon('M4 20.4h16M5.6 16.6l1-3.8L15.2 4.2l3 3-8.8 8.6Z');
export const Eraser = /* @__PURE__ */ icon('M4.4 14.8l9.2-9.6 6 5.6-8.4 9H8.8ZM9 10l6 5.6M8.8 20h11.4');
export const Copy = /* @__PURE__ */ icon('M8.4 8.4h8.4l3.2 3.2v8.8H8.4ZM5.6 15.6H4V4h11.6v1.8');
export const Flag = /* @__PURE__ */ icon('M5.6 20.8V4.4h12.8l-3.2 4.2 3.2 4.2H5.8');
export const Pin = /* @__PURE__ */ icon('M8.8 3.8h6.4l-1 5.8 3.2 3.4H6.6l3.2-3.4ZM12 13.2v7.4');
export const Star = /* @__PURE__ */ icon('M12 3.4l2.6 5.8 6.2.7-4.6 4.2 1.2 6.2-5.4-3.1-5.4 3.1 1.2-6.2-4.6-4.2 6.2-.7Z');
export const Bookmark = /* @__PURE__ */ icon('M6.2 3.8h8.6l3 3v13.6L12 16l-5.8 4.4Z');
export const BookmarkOn = /* @__PURE__ */ icon('M6.2 3.8h8.6l3 3v13.6L12 16l-5.8 4.4ZM9 10.2l2.2 2.2L15 8');
export const Link = /* @__PURE__ */ icon('M10 7.6H7.2L3.6 12l3.6 4.4H10M14 7.6h2.8l3.6 4.4-3.6 4.4H14M8.8 12h6.4');
export const Play = /* @__PURE__ */ icon('M7.4 4.6 19.2 12 7.4 19.4Z');
export const Pause = /* @__PURE__ */ icon('M8.4 5v14M15.6 5v14');
export const SquarePlus = /* @__PURE__ */ icon('M4 4h13l3 3v13H4ZM12 8.4v7.2M8.4 12h7.2');

/* ----------------------------------------------------------------- people */

export const Users = /* @__PURE__ */ icon(`${ring(9, 8.4, 3.7)}M2.6 20v-2l3-3h6.8l3 3v2M15.4 5a3.6 3.6 0 0 1 1.8 6.4M17.6 15l3.6 3v2`);
export const UserPlus = /* @__PURE__ */ icon(`${ring(9.4, 8.4, 3.8)}M2.8 20v-2l3-3h7.2l3 3v2M18.4 8.4v5.2M15.8 11H21`);
export const UserCheck = /* @__PURE__ */ icon(`${ring(9.4, 8.4, 3.8)}M2.8 20v-2l3-3h7.2l3 3v2M15.8 11l1.8 1.8 3.4-3.8`);
export const VolumeX = /* @__PURE__ */ icon('M3.8 9.4h3.4l4.6-4v13.2l-4.6-4H3.8ZM15.6 9.4l5.2 5.2M20.8 9.4l-5.2 5.2');
export const AtSign = /* @__PURE__ */ icon(`${circle(12, 12, 3.6)}M15.6 8.6v4.6l1.6 1.8 2-.6 1.4-2.4a8.6 8.6 0 1 0-3.4 6.8`);
export const Chats = /* @__PURE__ */ icon('M3 4h9.6l2.6 2.6v7H8.4l-3 2.8v-2.8H3ZM17.8 9.4H21v8.4h-2.4v2.6l-2.8-2.6h-5v-1.6');
export const ThumbsUp = /* @__PURE__ */ icon('M7.2 10.8V20H4v-9.2ZM7.4 10.8 11.4 3.6l2 1.4-.8 4.8h6.2l1.4 1.8-2 8.2H7.4');
export const Smile = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M8 14l2.2 2h3.6l2.2-2`, { fill: gem(9.2, 10, 1.2) + gem(14.8, 10, 1.2) });
export const SmilePlus = /* @__PURE__ */ icon(`${ring(11, 13, 7.8, -6, -78)}M7.4 14.8l2 1.8h3.2l2-1.8M18.4 2.8v6M15.4 5.8h6`, { fill: gem(8.4, 11.2, 1.1) + gem(13.4, 11.2, 1.1) });

/* ----------------------------------------------------------------- safety */

const SHIELD = 'M12 2.8 19.6 6v6.2l-3 5.2-4.6 3.8-4.6-3.8-3-5.2V6Z';
export const ShieldCheck = /* @__PURE__ */ icon(`${SHIELD}M8.4 11.8l2.6 2.6 4.8-5.4`);
export const ShieldBan = /* @__PURE__ */ icon(`${SHIELD}M8.4 8.2l7.2 7.4`);
export const ShieldAlert = /* @__PURE__ */ icon(`${SHIELD}M12 7.6v5`, { fill: gem(12, 15.8, 1.2) });
export const Lock = /* @__PURE__ */ icon('M5.6 11h12.8v9.4H5.6ZM8.2 10.8V7.2l2.2-2.6h3.2l2.2 2.6v3.6', { fill: gem(12, 15.6, 1.6) });
export const Key = /* @__PURE__ */ icon(`${ring(8, 15.8, 4.4)}M11.4 12.4l8-8M15.4 8.4l3 3`);
export const Fingerprint = /* @__PURE__ */ icon('M4.8 11.4A7.4 7.4 0 0 1 17 6M19.2 10.4v3.4M8 19.6c1-2.4 1.2-4.8 1.2-7.4a2.8 2.8 0 0 1 5.6 0c0 3-.2 5.6-1 8.2M12 12.2c0 2.8-.2 4.6-.6 6.6M5.2 16.2l.4-2M17.8 17.2l-.4 2.2');
export const Eye = /* @__PURE__ */ icon('M2.8 12 7.4 7.2h9.2L21.2 12l-4.6 4.8H7.4Z', { fill: gem(12, 12, 2.4) });
export const EyeOff = /* @__PURE__ */ icon('M10 7.2h6.6l4.6 4.8-2.6 2.8M14.6 16.8H7.4L2.8 12l2.8-3M4.4 4.4l15.2 15.2');
export const DoorOpen = /* @__PURE__ */ icon('M5 20.4V5l8.6-1.8v17.2M13.8 5.2h4.8v15.2M3 20.4h18', { fill: gem(10.8, 12.2, 1.2) });
export const Gavel = /* @__PURE__ */ icon('M12.6 4.2l7 7M15 6.6l-5.6 5.6 2.4 2.4L17.4 9M10.6 13.4l-6.2 6.2M12.6 20.4h8');

/* ----------------------------------------------------------------- states */

export const Info = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M12 11.2v5`, { fill: gem(12, 7.8, 1.3) });
export const Alert = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M12 7.4v5.4`, { fill: gem(12, 16.2, 1.3) });
export const Warning = /* @__PURE__ */ icon('M12 3.8 21 19.6H3ZM12 9.8v4.4', { fill: gem(12, 17, 1.1) });
export const Done = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M8 12.2l2.8 2.8 5.4-6`);
export const Refused = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M9 9l6 6M15 9l-6 6`);
export const Verified = /* @__PURE__ */ icon('M8.6 3.4h6.8l5.2 5.2v6.8l-5.2 5.2H8.6l-5.2-5.2V8.6ZM8.2 12.2l2.6 2.6 5-5.8');
export const Pending = /* @__PURE__ */ icon('M9.6 3.8 12 3.4l2.4.4M18 6l1.4 2 .8 2.2M20.4 13.8l-1 2.2-1.6 2M14.4 20.2l-2.4.4-2.4-.4M6 18l-1.4-2-1-2.2M3.8 10.2l.8-2.2L6 6');
export const Clock = /* @__PURE__ */ icon(`${ring(12, 12, 8.6)}M12 7.2V12l3.4 2`);
export const Timer = /* @__PURE__ */ icon(`${ring(12, 13.2, 7.4)}M12 9.2v4M9.6 3h4.8`);
export const Zap = /* @__PURE__ */ icon('M13.6 3 5.4 13.4h5.4L10 21l8.6-10.8h-5.4Z');
export const Wifi = /* @__PURE__ */ icon('M3 9.4 8 6.2h8l5 3.2M6.2 13.4l3.4-2.2h4.8l3.4 2.2', { fill: gem(12, 17, 1.8) });
export const WifiOff = /* @__PURE__ */ icon('M3 9.4l3.4-2.2M11 6.2h5l5 3.2M6.2 13.4l3-2M14.8 11.4l3 2M4.4 4.4l15.2 15.2', { fill: gem(12, 17, 1.6) });

/* ---------------------------------------------------------- things, places */

const BELL = 'M6.2 16.6v-6L9 6h6l2.8 4.6v6l1.8 1.8H4.4ZM12 5.8V3.6';
export const Bell = /* @__PURE__ */ icon(BELL, { fill: gem(12, 21, 1.3) });
export const BellRing = /* @__PURE__ */ icon(`${BELL}M3.2 8.8l1.4-3.4M20.8 8.8l-1.4-3.4`, { fill: gem(12, 21, 1.3) });
export const BellPlus = /* @__PURE__ */ icon('M17.8 13v3.6l1.8 1.8H4.4l1.8-1.8v-6L9 6h3.4M18 3.2v6.4M14.8 6.4h6.4', { fill: gem(12, 21, 1.3) });
export const BellOff = /* @__PURE__ */ icon('M10 6h5l2.8 4.6v3.8M16 18.4H4.4l1.8-1.8v-6l1.2-2M4 4l16 16M12 5.8V3.6', { fill: gem(12, 21, 1.2) });
export const Mail = /* @__PURE__ */ icon('M3.4 5.6h17.2v12.8H3.4ZM4 6.4l8 6.4 8-6.4');
export const Inbox = /* @__PURE__ */ icon('M3.4 13.4 6 5.4h12l2.6 8v5.4H3.4ZM3.6 13.4h5l1.4 2.6h4l1.4-2.6h5');
export const Archive = /* @__PURE__ */ icon('M3.4 4.6h17.2v4.2H3.4ZM5 9v10.6h14V9M9.6 13h4.8');
export const ArchiveOut = /* @__PURE__ */ icon('M3.4 4.6h17.2v4.2H3.4ZM5 9v10.6h14V9M12 16.6v-5M9.6 13.8l2.4-2.4 2.4 2.4');
export const EmptyBox = /* @__PURE__ */ icon('M4 9.6l8 3.6 8-3.6M12 13.4V21M4 9.8V17l8 4 8-4V9.8M4 9.4l3-4.6 5 3 5-3 3 4.6');
export const ImagePlus = /* @__PURE__ */ icon('M13.4 4.4H4v15.2h15.4V11M4.2 16.6l4.4-5 4 4 2.4-2.4 4.2 4.2M18.2 2.8v6.4M15 6h6.4');
export const ImageOff = /* @__PURE__ */ icon('M8 4.4h9l3 3v9M17.6 19.6H4V6M4.2 16.6l4.4-5 5.4 5.6M4 4l16 16');
export const Note = /* @__PURE__ */ icon('M4.4 4.4h15.2v10.2l-5 5H4.4ZM14.4 19.4v-5h5');
export const Scroll = /* @__PURE__ */ icon('M6 3.8h12v16.6l-3-2-3 2-3-2-3 2ZM9 8.4h6M9 12h6');
export const Clipboard = /* @__PURE__ */ icon('M9 5H5.8v15.4h12.4V5H15M9 3.4h6v3.4H9ZM9 11h6M9 15h6');
export const Book = /* @__PURE__ */ icon('M12 6.6 9.4 4.4h-6v14h6L12 20.6l2.6-2.2h6v-14h-6ZM12 6.8v13.4');
export const MapPin = /* @__PURE__ */ icon('M12 21l-6.6-8.4V7.8l4-4h5.2l4 4v4.8Z', { fill: gem(12, 9.6, 2) });
export const Devices = /* @__PURE__ */ icon('M12.6 17H3.4V4.8h15.2v3.6M8 20.4h4.6M15.4 11h5.4v9.6h-5.4Z');
export const Flask = /* @__PURE__ */ icon('M9.4 3.8v5.6l-5 9.4 1.4 1.8h12.4l1.4-1.8-5-9.4V3.8M8 3.6h8M7.4 14.8h9.2');
export const Home = /* @__PURE__ */ icon('M4 11 12 4l8 7v9.4h-5.4v-5.6H9.4v5.6H4Z');
