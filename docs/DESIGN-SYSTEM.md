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

## Global navigation

One menu serves every screen. It leads with six main routes (Home, Products, Explore, Community, AI tools, Deployments) in larger rows. Quieter groups follow: More to explore, AI directory and, after sign-in, Your workspace. "All sections" stays pinned below the list and opens the searchable directory, which holds every section, including those too quiet for the menu.

`components/layout/navigation-sections.ts` defines all three: `navigationGroups` is the full directory, `mainItems` the main routes, and `sidebarGroups` the quieter groups. Add a section to the directory first, then promote it. The most specific address wins, so `/tools/models` selects Models and not AI tools.

| Width | Navigation |
| --- | --- |
| 1024px and up | The menu stays open as a sidebar (244–256px). Visitors can fold groups or collapse the sidebar to the rail. Both choices persist in localStorage. |
| 851–1023px, or collapsed | Labelled rail (88px) with the main routes and More, which opens the directory. |
| 850px and below | A hamburger at the top opens the same menu as a drawer. The bottom dock stays: Home, Products, Explore, Discuss and More. Theme and seasonal controls live in the drawer. |

The sidebar and drawer sit at the inline start, so they are on the right in Persian. `--sidebar` holds the sidebar's current width; fixed elements that must stay clear of it should offset by that variable. Viewport media queries do not know about the sidebar, so check new page layouts at 851, 1024 and 1440px. Links prefetch on hover or focus only, because this many visible links would otherwise prefetch on every page. A chosen row lights up at once, before its page is ready. Rows are 30px high for a mouse and 44px on phones and touch screens.

Top-level section pages keep the phone dock. Detail pages show a bar with the menu, Back and Search. Explore has no header on phones, so its menu button opens the drawer with the `vhouse:open-menu` event.

The drawer and the directory are native dialogs. They trap keyboard focus, close with Escape, the backdrop or a selection, restore focus, and close when the layout changes. Below 380px the directory uses one column.

## Coding benchmarks and project gallery audit

**Pass, 90/100.** No blocking failure in the sampled Chromium flows. Makers can compare tested coding setups, inspect the source, and browse project images without a pointer hover. The reference was the three-chart comparison on [Artificial Analysis](https://artificialanalysis.ai/). The numbers come from the [two benchmark publishers](TOOLS-DIRECTORY.md#coding-benchmarks).

| Check | Score | Evidence and deductions |
| --- | ---: | --- |
| Task completion and feedback | 24/25 | Sorting, clearing empty searches and downloading all 76 terminal setups worked. Feature results stayed separate. Voting recovered from a simulated 503. Publisher results can take a day to appear. |
| Accessibility and input | 22/25 | Tab, Enter, Space, Escape and focus return worked in the sampled flows. Touch gallery buttons measured 44px. The lowest sampled contrast for benchmark text was 5.92∶1 in light mode and 7.45∶1 in dark mode. Screen reader announcements remain unverified. |
| Layout and responsiveness | 13/15 | No page overflow at sampled widths or doubled text at 320px. At that extreme, long headings can break mid-word and the directory strip needs horizontal scrolling. |
| Hierarchy and readability | 13/15 | The winning value appears first in each chart. The overview still uses angled labels. Some scatter points overlap, so use the setup selector to inspect them. Long project titles use ellipses in narrow cards. |
| Visual coherence and craft | 14/15 | Cards retain a 16∶10 frame, aligned actions and a consistent provider mark across charts. The movable buddy can still overlap a project card when scrolling. |
| Copy and interaction details | 4/5 | Each test names the source, check or fallback date and units. The compact project Follow control relies on an icon and accessible label. |

### Reproduction and fixes

- Open AI tools, then Benchmarks at 1440px. The floating buddy originally hid the first chart label. It stays off the benchmark page. The active benchmark now uses a filled background without a bottom stripe. Sort by cost and time with the keyboard and check the leading agent and model. Open Feature work to verify that only published scores appear.
- Follow Explore all models. Filter to GPT-6 Astra, choose a reasoning effort, switch the horizontal axis and inspect the five pass rates. Try a query with no matches and clear the filters. At 375px and 1440px, the plot originally wrapped tick labels one character per line. Axis labels now stay on one line. At 320px with doubled text, the chart drops alternate value labels and the full numbers remain in the expandable rows.
- Open Projects at 1200, 1280 and 1440px with the sidebar open. The catalog now fits four cards. Check 1024, 851, 768, 390 and 320px for reflow. Narrow cards compact the action row and give the maker more room. With a multi-image project, switch both ways before hovering and check that manual navigation stops autoplay. Single-image cards have no arrows.
- At 320px, double the root font size on the English pages. The directory heading and search bar previously widened the document to 348px and 535px respectively. Both now fit 320px. Check Persian direction, light and dark themes, reduced motion, empty directory, failed vote, long titles and pagination with the directory, project-grid, project-gallery and card-vote browser specs.
