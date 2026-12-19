# Asset provenance

| Asset | Origin | License |
|---|---|---|
| `assets/mark.svg`, `public/favicon.svg`, `public/icons/*.png` | Original ONYVIQ mark, drawn for this project; PNGs rendered by `scripts/render-icons.mjs` | Project-owned |
| `public/demo/*.svg` | Original vector illustrations made for this project. Fictional, no real places, people or photos | Project-owned |
| Inter (via `@fontsource-variable/inter`) | Rasmus Andersson | SIL Open Font License 1.1 |
| Instrument Serif (via `@fontsource/instrument-serif`) | Instrument | SIL Open Font License 1.1 |
| Icons (via `lucide-react`) | Lucide contributors | ISC License |
| `src/design/eclipse/onyviq/portraits/p01–p16-{96,192,300}.webp` | Asset pack „ONYVIQ-Eclipse-Assets“, supplied by the project owner (December 2026). Described in the pack as 16 fictional, AI-generated portraits of adults. Renamed per size, pixels unchanged | Provided by the project owner for this project. The pack does not name the generator or its licence terms: **confirm both before any production use** |
| `src/design/eclipse/onyviq/fx/*.svg` (horizon, edge, facet, dust · champagne and platinum) | Same asset pack, supplied by the project owner. The PNG variants and the preview sheet of the pack are not shipped | Provided by the project owner for this project |
| `src/design/eclipse/onyviq/onyviq.css` | Based on the stylesheet of the same pack, adapted to the effect levels Ruhig/Lebendig and the three themes | Project-owned adaptation |

Fonts are bundled locally. No external font CDN, analytics or trackers are used.

## Rules for the portraits

- Only for clearly labelled **fictional demo personas** (`DEMO_PORTRAITS` in `src/adapters/demo/seed.ts`):
  a fixed id → image table, never derived from nickname, role, rank or list position, never repeated.
- Every place that shows a portrait in large size says „Fiktive Demo-Person · KI-generiertes Bild“.
- Self-registered demo identities and all other people keep monograms.
- Never used for real accounts, never as message content, never as advertising material
  that suggests real members.
