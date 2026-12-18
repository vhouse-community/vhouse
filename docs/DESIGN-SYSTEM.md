# Design system

The home page pairs a Persian headline on the right with a wireframe orbit on the left. Project art introduces most of the secondary color. Interior pages use simpler lists, forms and cards. On small screens the artwork and content stack in reading order.

| Token | Color | Role |
| --- | --- | --- |
| Canvas | #090A0C | Page background |
| Surface | #111317 | Panels and fields |
| Border | #25282E | Dividers and outlines |
| Text | #F4F4F5 | Primary type |
| Lime | #D5FA62 | Primary actions, focus and launch imagery |
| Violet | #A78BFA | Community and collaboration |
| Cyan | #67C8FA | Technology |
| Orange | #FF9566 | Requests |

Atkinson Hyperlegible Next is the interface and display typeface. Vazirmatn is used for Persian interface text and member content, Inter for Russian and Cyrillic interface text, and Geist Mono handles technical labels. The app serves its fonts locally. Navigation and search use frosted surfaces with solid fallbacks for reduced transparency and higher contrast. The homepage pairs indigo and slate gradients with a fine grain texture.

The original SVGs share fine strokes and geometric projections. Stage art represents idea, building, beta, live, growing and open source. Motion in art preserves card geometry, and reduced-motion preferences suppress animation. Native forms and dialogs provide keyboard controls. Supplement color with readable text or icons for important state changes.

## Catalog imagery

The demo projects use original screenshots. Review the web previews for readable dashboard layouts, the mobile previews for paired phone screens, and the game previews for gameplay that stays legible at card size.

- Dashboard hierarchy. [Productivity Dashboard by Sandro Tavartkiladze](https://dribbble.com/shots/22106450-Productivity-Dashboard)
- Mobile presentation. [Habit & Focus Product Suite by Andrew Oliinyk](https://dribbble.com/shots/27328988-Habit-Focus-Product-Suite)
- Gameplay as the focal point. [Pixel Gaming Dashboard Design by Pradeep Kumar](https://dribbble.com/shots/22049166-Pixel-Gaming-Dashboard-Design)

## Homepage and navigation audit

The primary tasks are finding this week’s launches, opening a project, and reaching the publication form. The review covered the actual dark RTL interface at 320, 390, 768 and 1440 px in Chromium. At 320 px it also checked doubled root text size.

| Category | Score | Evidence and remaining gap |
| --- | ---: | --- |
| Task completion and state feedback | 24/25 | Launch and search failures can recover. Filter counts are announced, with no visible count. |
| Accessibility and input | 21/25 | Keyboard navigation, Escape and focus restoration passed. Cards repeat the same destination in two links. A screen-reader pass is pending. |
| Layout and responsiveness | 15/15 | No horizontal overflow at the tested widths or at doubled root text size. |
| Hierarchy and readability | 14/15 | The shorter mobile orbit brings the feed forward. On narrow screens, viewing the first project title still takes a scroll. |
| Visual coherence and craft | 14/15 | The wireframe orbit and product illustrations retain their hierarchy. At 320 px, categories and sorting occupy three rows. |
| Copy and interaction details | 4/5 | Partial search failures preserve available results. The warning does not identify which source failed. |

The homepage and shell scored **92/100** with no blockers in the sampled tasks. The browser suite covers menu and launch-jump focus, search and feed recovery, layout, and reduced motion. This score covers the homepage and shell only.

The expanded demo catalog uses stock portrait stand-ins for fictional maker accounts and related photos in the project galleries. Figures and conversations are fictional test data. [Unsplash license](https://unsplash.com/license)

- Maker portraits. [Ali fixture](https://images.unsplash.com/photo-1535713875002-d1d0cf377fde) · [Sara fixture](https://images.unsplash.com/photo-1488426862026-3ee34a7d66df) · [Nima fixture](https://images.unsplash.com/photo-1500648767791-00dcc994a43e)
- Gallery photos. [Workspace](https://images.unsplash.com/photo-1498050108023-c5249f4df085) · [Studio](https://images.unsplash.com/photo-1516321318423-f06f85e504b3) · [Mobile](https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c) · [Landscape](https://images.unsplash.com/photo-1472396961693-142e6e269027) · [Arcade](https://images.unsplash.com/photo-1550745165-9bc0b252726f) · [Space](https://images.unsplash.com/photo-1446776811953-b23d57bd21aa) · [Winter](https://images.unsplash.com/photo-1418985991508-e47386d96a71)

Development builds show the demo dossiers for seeded projects. For a private production-style review build, set `NEXT_PUBLIC_VHOUSE_DEMO=1` before building to include the stock portraits, gallery photos and fictional analytics in the rendered demo.

- Additional forum portraits. [Roya fixture](https://images.unsplash.com/photo-1531123897727-8f129e1688ce) · [Arman fixture](https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d) · [Laleh fixture](https://images.unsplash.com/photo-1544005313-94ddf0286df2)

## Shared select controls and recovery

Use `components/ui/select.tsx` for every visible dropdown. The Radix primitive owns keyboard navigation, typeahead, Escape, focus return, scrolling and viewport collision. `variant="field"` fills its form label; the default filter variant shows a compact supporting label on desktop. Both have a 44px target and use the shared control surface and hover tokens. Long member-created option names wrap in the popover and truncate inside the trigger. Form selects retain a hidden native control for FormData; empty choices map back to an empty string. Required selection errors focus the visible trigger and show an associated message.

Discovery toolbars stack their search box above two columns of filters on narrow screens. Form pairs become one column below 600px. Use `LoadError` with a retry callback for recoverable fetch failures; do not reload forms after validation or save errors. Empty filtered results offer a clear-filters action. Mobile navigation uses the short label “Discuss” to avoid splitting “Community” at 320px.

## Color themes

The header Appearance menu offers System (default), Light, and Dark. System follows `prefers-color-scheme` changes, with dark as the fallback when detection fails. Explicit choices persist under `vhouse:theme` in localStorage and synchronize between tabs. System removes that override. A synchronous head script applies the resolved theme before paint; shared color tokens and component overrides cover both palettes without recoloring product media.
