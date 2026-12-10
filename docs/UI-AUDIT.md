# Project and profile UI audit

The review covers finding a project, inspecting screenshots, visiting the project, checking its level and owners, and moving between a maker's public profile and account. It uses the vhouse checkout updated to `7514db1` and a fictional local SQLite catalog. The reference JamJoys project was unavailable in the local catalog. A fixture with a 420 × 850 phone screenshot, a desktop screenshot, and three owners reproduced the reported layout.

## What landed upstream

| Area | Changes |
| --- | --- |
| Discovery and language | Persian and English interface, RTL and LTR layout, improved direction detection for mixed-language content, and paginated projects. |
| Community | Unified discussions, help requests and build updates, a daily build board, groups, follows, saves, notifications, direct messages, editorial pages and newsletter tools. |
| Projects and profiles | Co-owners and owner search, a unified profile and dashboard, editable usernames and profile photos, and shared AI model and agent stacks. |
| Agent access and delivery | MCP access scoped to project and profile work, with OAuth, API keys and approval for writes. Production deployment gained a GitHub Actions approval gate. Home-screen metadata and icons were already present. |

Newsletter delivery and Plus trials have local fixtures. Their current limits are covered in the [community guide](COMMUNITY-PLATFORM.md). Project and profile agent permissions are documented in the [MCP guide](MCP.md).

## Findings and changes

| Priority | Observed behavior | Change and retest |
| --- | --- | --- |
| High | At 390px the phone screenshot filled a 337 × 189px card frame with `object-fit: cover`. The crop cut off the top and bottom of the product UI. The first image was the only image readers could see from a card. | The same gallery serves discovery, home, public profiles and project detail. It keeps every screenshot in frame, opens on the maker's chosen cover, and supports touch, direction-aware arrow keys, and 44px previous and next controls. Try a multi-image project on a 390px viewport. Swipe, then click its cover to open the full gallery. |
| High | At 1440px the detail view put a single portrait screenshot in a roughly 895 × 521px frame. The description sat below it and the level meter started at about 884px. | The portrait gallery now uses a roughly 437 × 458px media area with the description beside it. On the test project the level meter moved to about 439px and the visit button moved alongside the intro. Owners and launch facts have separate headings and icons. |
| Medium | Status and rank preceded the title on cards. Equal grid heights across rows also gave short mobile cards an empty area above their footers. | Project name, tagline and vote come first in the card body. Status, rank and technologies follow. Rows size to their own content with card footers aligned within each row. |
| Medium | A public profile with skills, collaboration details and an AI stack could put all of that before the project list on mobile. The account edit action sat among general shortcuts. | Public profiles lead with the avatar and bio, then give readers direct links to projects, posts and maker details. Detail panels sit beside the projects on desktop and follow them at narrow widths. The signed-in profile puts publishing and editing in the account card and gives analytics more width on large screens. Uploaded photos keep their framing and failed photos fall back to initials. |
| Medium | A first-tier project read as muted metadata, and the large crest made the level progress harder to scan. | The five existing tiers now use sky, mint, rose, violet and gold. The project level panel shows the crest, tier, meter and votes to the next level as one group. Check a vote that crosses a threshold and verify that the tier, progress and label update together. |

## Image and mobile implementation

- Use a screenshot of the main product task as the first image. For a mobile product, include a whole phone screen. Put additional screens or a landscape walkthrough after it. Use the star in the project editor to set the cover. The editor supports up to five images and prepares uploads to a maximum 1600px long edge and 512 KiB per image.
- Keep uploaded images on a contained stage. The card frame stays consistent across project types, and portrait covers get a taller frame in detail. A project with one image skips carousel controls. A project with an unavailable image shows a placeholder and keeps its other slides reachable. The gallery respects reduced motion and does not advance on its own.
- Use a square face-centered portrait for maker profiles. The existing uploader prepares a center square, so leave room around the face in the source image.
- The next image performance step is to measure a full six-card page on a throttled mobile connection with five real screenshots per project. If image transfer dominates, serve a smaller card rendition and reserve the full image for detail. The current upload compression and lazy loading help, and the preview still uses the original uploaded asset. Cover art direction and network savings are separate decisions.

## Web manifest

Next.js serves [the app manifest](../apps/web/app/manifest.webmanifest) at `/manifest.webmanifest` and links it from page metadata. It keeps the existing root app identity and standalone mode, with 192px and 512px icons. The update adds a description and shortcuts to Projects, Community and Profile. The 180px Apple touch icon is supplied by [the app icon file](../apps/web/app/apple-icon.png).

To verify a deployment, open Chrome DevTools **Application → Manifest** on the HTTPS origin. Confirm that both icon sizes load, inspect the maskable icon preview, and launch the installed app and its shortcuts. On an iPhone, try Safari **Share → Add to Home Screen**, then reopen from the Home Screen and check navigation. The local check confirmed the manifest content type, icon responses, Apple icon link and shortcut paths. Installed launches on physical devices are unverified. [Web app installation requirements](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)

## Verification and score

The review sampled Chromium at 320, 390, 768 and 1440px. It covered dark Persian RTL and light English LTR, including doubled root text size at 320px, touch and keyboard gallery movement, and profile edit recovery. Release sign-off still needs VoiceOver and TalkBack, real-device installation, and network measurements with production-size uploads.

| Category | Verified score | Deduction |
| --- | ---: | --- |
| Task completion and feedback | 23/25 | Physical-device standalone launches are unverified. |
| Accessibility and input | 19/25 | Keyboard focus, named controls and touch interaction were exercised. Screen-reader output is unverified. |
| Layout and responsiveness | 14/15 | No horizontal overflow at the sampled detail widths. Wider coverage at doubled text size is unverified. |
| Hierarchy and readability | 14/15 | Portrait covers remain smaller in cards than in project detail, so dense screenshots take an extra tap to read. |
| Visual coherence and craft | 13/15 | The audit used local fixtures. Real project media and profile combinations beyond those fixtures are unverified. |
| Copy and interaction details | 5/5 | Gallery controls and counts localize, broken images have a named state, and profile save failures preserve the draft. |

**Verified score 88/100** for the sampled web flows. The thresholds and colors are in [project ranking](../apps/web/lib/project-ranking.ts) and [ranking styles](../apps/web/components/ranking/ranking.module.css). The [gallery regression](../tests/browser/project-gallery.spec.ts) covers touch, keyboard, image failure and progression, and the [profile regression](../tests/browser/profile.spec.ts) covers upload, failed save and recovery.

## Publishing and monthly estimates follow-up

The editor now offers technology search with library icons, an image type for each upload, and monthly user and revenue estimates. The public project highlights its most recent reported month near the media and shows past months on demand. Use the star to choose the card cover independently of the image type. The monthly figures are optional and marked as maker-reported.

In the first 390px pass, the portrait gallery took most of the remaining viewport. The shorter portrait stage and full-image control brought the estimate panel from about 790px to below 700px while keeping the screenshot intact. At 320px with doubled text, the stack fields initially caused horizontal scrolling. The corrected field grids fit the full 305px content width, including the estimate history in light mode. Gallery arrows, image expansion, image type selectors, and technology results measured 44px in height. Revenue and user labels measured at least 5.3:1 contrast across both themes.

The publishing flow passed in Chromium with keyboard search, custom technologies, image labeling and reordering, a zero revenue figure, a currency change, and reopening the saved project. Review score **91/100** for the sampled flow, with task completion and feedback 24/25, accessibility and input 20/25, responsiveness 14/15, hierarchy 14/15, visual coherence 14/15, and copy and interaction 5/5. Native mobile keyboards and screen readers remain unverified. The [publish and edit regression](../tests/browser/vhouse.spec.ts) and [gallery regression](../tests/browser/project-gallery.spec.ts) cover the path.
