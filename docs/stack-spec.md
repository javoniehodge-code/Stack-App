# Stack — User Flows and Functional Spec

Nov 24, 2026 · @Jay

Create-flow revision agreed Nov 29, 2026. The [v4 implementation plan](create-flow-v4-plan.md) tracks delivery against the imported [handoff](../project/party-mode/create-flow-v4/README.md). These are target requirements; pending tasks are not shipped behavior. Open design decisions and source conflicts are recorded in the plan.

Profile revision agreed Nov 30, 2026. The [Profile v2 plan](profile-v2-plan.md) and [versioned handoff](../project/party-mode/profile-v2/README.md) define the queued profile work, including retirement of Asks, Manage stacks and Featured. Create-flow work remains the active priority until completed. Profile requirements below are target behavior, not a claim that the UI has shipped.

This spec defines what Stack v1 (Party Mode) does from each user's point of view, so a coding agent can build it without the design thread. It covers the creator and visitor journeys, the full Stack lifecycle, and every screen in the current mockups.

## Scope and how to read this

**Sources, in priority order.** 1) Decisions made in the design conversation (latest wins). 2) The current mockups: the Party Mode app page and the Party Mode create flow. 3) Proposed defaults in this doc. The original Stack App and Create Flow pages are superseded and are not to be built.

**Labels used throughout.**

- **Agreed:** a decision already made. Build as written.
- **Proposed default:** a routine gap filled in by this spec. Build as written unless changed.
- **Decision needed (D-n):** a choice about publishing, privacy, access or someone's work. All are now decided; see Decisions for me.
- **Conflict (C-n):** the mockup does something an agreed decision or another rule contradicts. See Conflicts.

**In scope for v1.** Creating, editing, publishing and deleting Stacks; visibility (Public, Unlisted, Private); per-pick micro-tags and themes; Home feed, Explore and search; profiles (your own, and the public profile everyone else sees); Save, Like, Repost, Comment, Follow; sharing as a Reels/TikTok video and a link-in-bio web page; Inbox (Activity and Messages); sign-in with Google or an email code; profile photos; settings, blocking and reporting; the content rules for every Stack.

**Out of scope for v1 (Agreed).** Quarterly Wrapped (designed but hidden; keep the code path off). Per-pick replies. Changes ported from Project Louie.

**Platform.** Mobile-first web app with real URLs. The mockups show an iPhone frame, but every screen below must work in a mobile browser, because shared links open there.

## Core concepts and data model

Every object below needs a server-side record. The mockup keeps everything in browser storage; production must not.

| Object | Key fields | Rules |
| --- | --- | --- |
| User | id, verified email, sign-in methods (Google, email code), name, handle (unique, past handles reserved), bio, photo (400×400 crop), socials (X, Instagram, TikTok, Facebook, email), contact button (type + URL), up to 2 featured websites, show follower counts (bool), up to 3 ordered Public Stack pins (Profile v2; replaces featured Stack/caption) | Handle is the public URL segment. Past handles are kept, redirect, and can't be taken by anyone else (Agreed, D-1). Proposed default: 3–30 characters, letters, numbers, dot and underscore, case-insensitive unique. |
| Stack | id, owner, title (≤60), description (≤160), theme (emoji + color), is place stack (yes/no), city (optional, ≤80), categories (0–2 from the 12 below; optional), visibility, sections, publishedAt, updatedAt, remixedFrom | Permanent id is its identity; slug is fixed at first publish (Agreed, D-1). No total-character limit; see Content rules. |
| Section | id, title (≤40, required when the section exists), ordered items (≥1 to publish); no description | Up to 5 per Stack. Items may also sit outside any section. |
| Pick (line) | **stable id**, format (numbered or bulleted), heading (≤80, required, plain text), subheading (≤150, optional), up to 2 links stored separately (each a URL ≤2,048 + optional display name ≤40; not counted toward limits; Agreed Nov 26), tags (≤3) | Sends and messages point at the pick's permanent id, never at its position (Agreed, C-1). |
| Micro-tag | fixed set in 5 groups: Highlight (Must-do, Hidden gem, New), Price (Free, `$`, `$$`, `$$$`; pick one), Good for (Kid-friendly, Date night, Solo-friendly, Groups, Veg options), Know before (Cash only, Book ahead, Go early, Walk-in, Expect a line, Quick read, Dense, Great on audio), When (Brunch, Late night, Sunset) | Written from the creator's point of view, not as reactions (Agreed). Creators can also type their own tag (≤20 characters), e.g. "Outdoor seating"; a typed tag has a neutral color. |
| Draft | id, owner, all Stack fields, step reached, editOf (stack id or null), remixedFrom | Only the owner can see drafts. |
| Social records | like, save, repost (+ note), comment, follow, block | Each is per user per stack (or per user pair). |
| Message | thread, sender, either text or a pick card | Inbox › Messages. |
| Activity | recipient, actor, type (like, comment, remix, save, repost, follow), stack, read | Inbox › Activity. A follow has no stack; one per follower per person (Agreed). |

**Categories (Agreed).** A Stack can have up to 2 of these 12 categories; they are optional (Agreed Nov 27). They power Explore tiles, topic chips and search; creators can't type their own.

| Category | What fits |
| --- | --- |
| Art & Design | Architecture, photography, interiors, illustration, creative inspiration |
| Technology | AI, software, gadgets, coding, useful digital tools |
| Business & Money | Entrepreneurship, careers, marketing, investing, personal finance |
| Learning | Courses, tutorials, research, study resources, how-to guides |
| Health & Wellness | Fitness, nutrition, mental health, skincare, self-care |
| Food & Drink | Recipes, restaurants, coffee, bars, cooking |
| Travel & Places | Trip guides, local discoveries, itineraries, places to visit |
| Style & Shopping | Fashion, beauty, wish lists, gift guides, product finds |
| Home & Living | Gardening, DIY, organization, parenting, pets, everyday life |
| Entertainment & Culture | Movies, TV, music, books, podcasts, internet culture |
| Sports & Outdoors | Sports, hiking, camping, cycling, outdoor activities |
| Games & Hobbies | Video games, tabletop games, crafts, collecting, personal projects |

**Content rules (Agreed).** Every Stack is short, scannable and mainly a list. These replace all earlier limits.

| Element | Limit | Required? |
| --- | --- | --- |
| Stack title | 60 characters | Yes |
| Stack description | 160 characters | No |
| Sections | 5 per Stack | No |
| Section title | 40 characters | Yes, when a section exists |
| Items | 20 per Stack, across sections and unsectioned items (15 until Dec 12) | At least 1 to publish |
| Item heading | 80 characters | Yes |
| Item subheading | 150 characters (100 until Dec 12) | No |
| Item tags | 3 per item | No |
| Tag text | 20 characters per tag | Yes, when a tag exists |

- Sections hold a title and items only, and every section needs at least one item to publish. Items can exist without a section.
- No standalone paragraphs or other text blocks.
- No manual line breaks in any title, heading, description, subheading or tag; typed or pasted breaks become spaces. Text wraps naturally.
- Item URLs are stored separately and don't count toward limits. There is no total-character limit.
- Tags carry quick details ("Kid friendly", "Outdoor seating", "Must visit"); subheadings give a brief reason or context.
- Drafts can be incomplete; every required field and limit is enforced at publish (including publishing an edit).
- Counters appear near a limit; exceeded limits are explained, and text is never silently cut off.
- At the item, section or tag limit, the add control is disabled and explains why.
- The server applies the same validation and rejects a publish that breaks any rule.

Example item: **Café Regina** · "Excellent iced coffee and a small patio." · `Coffee` `Outdoor seating` `Must visit`

**Existing content (Proposed default).** Stacks made before these rules keep displaying as they are. Opening one in the editor converts paragraph and bold lines into bulleted items, and the editor lists anything over the new limits; it must be fixed before Publish.

**Visibility (Agreed).** Visibility is set per Stack and protects content, not identity. Every profile is public in v1; there are no private accounts (D-5).

| Visibility | Who can open it | On the creator's profile or in discovery |
| --- | --- | --- |
| Public | Anyone | Yes |
| Unlisted | Anyone with the link; people who have it can pass it on | No |
| Private | Only the owner | No |

**On screen it's called Invite Only (Agreed Nov 30).** Every label for the Unlisted visibility reads **Invite Only**: Finalize's Privacy panel and tab, the "Who can see this stack?" sheet, the share sheet and the profile. The combined owner list is labelled **Private & Invite Only**. This spec says "Unlisted" for the same setting, and the stored value stays `unlisted`. Sentences use lower case ("Now invite only · anyone with the link can view").

A creator's public profile shows only Public Stacks and gives no sign of anything else: no Unlisted or Private titles, thumbnails or counts. The stack count visitors see counts Public Stacks only. There is no "Private view / Public view" toggle (Agreed, removed): the owner always sees their own profile with everything they own, and everyone else always gets the public profile at /{handle}.

Known limit: v1 can't do "only my friends can view this." Unlisted links can spread, and Private is owner-only. If sharing with chosen people becomes a common request, that justifies adding restricted sharing later.

**No XP or levels (Agreed).** There are no points, levels or level-up moments anywhere in v1.

**Other records (Agreed through the new screens).** Report: reporter, kind (stack, comment, account), target, reason (one of 7), details (≤500; required for Something else), createdAt, status; one per reporter per target. Message thread: two participants, messages (text ≤1,000 or a pick card), read state per participant.

## Global rules

These apply to every flow unless a flow says otherwise.

**Navigation (Agreed).** A floating bottom bar with five items, left to right: Home, Explore, Create (centre, yellow +), Profile, Inbox. Inbox shows an unread badge (Activity unread + unread message threads, capped at "9+"). Opening Inbox clears the badge; it counts again what arrives after that (Agreed Nov 29, like Instagram). Tapping a bar item resets the back history and opens that tab's root; tapping the tab you're on scrolls its screen to the top instead (Dec 4; nothing happens at the top, and Profile keeps its tab). The bar is hidden on Stack detail and inside Create. Everywhere else it stays fixed at the bottom, full size, while scrolling (see Bottom navigation on mobile below). Look (Agreed Dec 4, "frosted float"): a translucent cream pill over the page with a 16 px blur; the current tab is ink on a faint ink tint, the others muted; Create stays the yellow square.

**Back.** Every pushed screen (Stack detail, another user's profile, Settings, Blocked accounts) has a Back control that returns to the exact previous screen, scroll position and tab. Back must sit below the device status bar and stay tappable (Agreed fix). With no history (for example a deep link), Back goes to Home. An open sheet or menu closes first: Back (and Escape) closes it where it was opened and leaves no extra history step, and focus returns to what opened it. This includes the Share sheets and the sign-in sheet (Agreed Dec 3); the editor keeps its own Back rules (Flow 1).

**URLs (Agreed).** Every screen has a URL so refresh and shared links work:

| Screen | URL |
| --- | --- |
| Home | `/` |
| Explore / search | `/explore`, `/explore?q=term`, a category `/explore?cat=Food %26 Drink` |
| Stack (in app and as shared link) | `/{handle}/{stack-slug}` |
| User profile | `/{handle}` |
| Own profile tabs | `/me`, `/me/saved`, `/me/reposts`, `/me/drafts` |
| Create / edit | `/new`, `/drafts/{id}`, `/{handle}/{slug}/edit` |
| Inbox | `/inbox`, `/inbox/messages` |
| Settings | `/settings`, `/settings/blocked`; retired `/settings/stacks` bookmarks redirect to the relevant owner-profile list |

**URL rules (Agreed).**

- **Slugs:** the Stack title in lowercase, accents removed, words joined by dashes. If the same person already has that slug, add `-2`, `-3` and so on.
- **Changes:** when a username changes, every URL moves to the new username and the old ones redirect. When a title changes, the slug stays as it was at first publish, so links never change (D-1).
- **Reserved usernames:** these can never be usernames because the app uses them for its own pages: `explore`, `me`, `new`, `drafts`, `inbox`, `settings`, `help`, `terms`, `privacy`, `buckets`, `login`, `signup`, `api`, `admin`, `about`, `support`, `stack`.

Link rules (Agreed, D-1): every Stack has a permanent internal id, and the URL is only a way to find it. The slug is set from the title at first publish and never changes when the title changes. When a user changes their username, URLs switch to the new username and every old-username URL redirects automatically. Previous usernames stay reserved to their original account forever, so no one else can take them. Later (not v1): creators may edit a Stack's slug, with a warning; the old slug stays reserved and redirects. Sheets and modals do not get URLs; refreshing with one open returns to the screen under it.

**Signed-out access.** A signed-out visitor can browse Home, Explore, search, other profiles, and any Public or Unlisted Stack. Any action that writes data opens the sign-in modal first:

| Action | Sign-in prompt text |
| --- | --- |
| Create (+) | Sign in or create an account to start a stack. |
| Publish, Save draft, keep draft on exit | Sign in to publish / save / keep this draft. |
| Like, Save, Repost, Comment, Follow | Action-specific line, e.g. "Sign in to save stacks to your profile." |
| Send a pick | Sign in to send picks. |
| Profile tab | Profile shows "Sign in to see your profile" with a Sign in / Create account button. |

The modal offers **Sign in / Create account** and **Not now**. After a successful sign-in, the action the user tried runs automatically (Agreed behaviour in the mockup). Not now closes the modal and changes nothing.

**Saving (Proposed default).** Every write goes to the server. Optimistic UI is fine for likes, saves and follows: show the change at once, roll it back with a toast "Couldn't save. Try again." if the request fails. Publishing, saving edits, visibility changes and deletes wait for the server and show a spinner on the button; on failure the user stays where they are with their input intact.

**Blocking.** Stacks, comments and profiles of blocked users are hidden everywhere for the blocker. The blocked user cannot see the blocker's profile or stacks and is not notified (Agreed copy).

**Toasts.** Short confirmations appear above the nav bar for about 2 seconds; undo toasts stay 5 seconds.

**Mobile scrolling (Agreed; widened Dec 4).** On phones, Home, Explore, Profile, creator profiles, Inbox, Settings and follow lists scroll as normal documents: the page itself scrolls, not a panel inside a full-height wrapper, so every mobile browser can tuck its toolbars away. The editor keeps its full-screen layout. The Stack page (owner, Dec 4) opens looking as it always has; once you scroll, the page scrolls and the card grows to its full length, still a card in its coloured frame; Back and ⋯ scroll away; the action bar is the card's bottom edge: pinned to the bottom of the screen at the top of the page; once you scroll down it slides away and waits at the end of the card until you're back at the very top. No tag filter (removed Dec 4); a pick's tags are plain labels. The background is cream to every edge, content stays clear of cutouts and system bars (safe areas on every side), and the bottom bar, toasts and sheets are pinned to the screen.

- **No viewport-height scroll trap on these routes.** No `height: 100vh` / `100dvh` wrapper with an inner `overflow: auto` panel, and no `overflow: hidden` on `html` or `body`, except while a sheet or dialog is open (the page behind it stays still). Use `min-height: 100dvh` where a minimum is needed, with `100vh` as the fallback.
- **The page header scrolls away with the content.** Not fixed or sticky on these routes (owner, Dec 4: seen on load or back at the top). Select mode's and Move's bars stay pinned at the top. Back returns to the same place on the feed and Explore.
- **Safari's own toolbar behavior.** Because the document scrolls, Safari collapses its address bar and toolbar naturally. No JavaScript scroll handlers for this. The viewport meta includes `viewport-fit=cover`.
- **The last item stays reachable** with the toolbar expanded or collapsed (see the bottom padding rule below).

**Bottom navigation on mobile (Agreed Nov 29, for the live web app).** Stack's bottom bar stays fixed and full size at the bottom of the screen; it doesn't hide or shrink while scrolling. Since Dec 4 it floats over the page (content scrolls under it and shows through, blurred), and each screen that shows it leaves room at the bottom, so the last item scrolls fully clear of it. Tried and dropped on Nov 29: sliding away while scrolling (PR #66) and shrinking while scrolling (PR #67, not merged). Since Dec 4 the browse screens scroll as the page (see Mobile scrolling), so the browser's own toolbars can shrink.

**QA before launch (on a real iPhone in Safari).** Open a long Stack list on Home and a creator profile, and scroll to the very bottom: the last item and its buttons are fully visible and tappable above the bar, and the bar doesn't move while scrolling, including on the home screen web app (Add to Home Screen) and in landscape.

**Accessibility (Agreed, required for launch).** Target: WCAG 2.2 AA.

- **Real controls.** Anything tappable is a real `<button>` or `<a>` link, never a clickable `<div>` or `<span>`. A whole card that opens a Stack makes its title the link and stretches the link's tap area over the card, so the Like, Save and Share buttons inside stay separate buttons.
- **Names for icon buttons.** Every icon-only control has a spoken label ("Back", "Share profile", "Save", "Move up", "Delete item" and so on). Toggles are switches that announce on/off; tab rows announce which tab is selected.
- **Keyboard.** Everything works with Tab, Enter and Space. A visible focus ring (3 px pink outline) shows on keyboard focus only. Sheets and dialogs keep focus inside while open, close with Escape, and return focus to the button that opened them.
- **Screen readers.** Toasts and save status are announced politely. Photos have alt text; decorative emoji and wallpaper are hidden from screen readers. Every input has a label, not just a placeholder.
- **Touch targets** are at least 44 × 44 px, including the small send button (their visible circle can stay 28 px with a larger invisible hit area).
- **Contrast.** Text meets 4.5:1 (3:1 for large text and icons), including gray subheadings and text on theme colours.
- **Reduce Motion** turns off the wallpaper drift, slides and other animation.
- **Text size.** Layouts hold up when the phone's text size is set to 200%.
- **Prototype status:** the design now has keyboard access, labels, focus rings, announced toasts and Reduce Motion. Its clickable `<div>`s use button roles as a stand-in; the live app uses real buttons and links as above.

**QA before launch (accessibility).** VoiceOver on iPhone: create, publish and share a Stack without looking. Keyboard only on desktop: the same tasks. Run an automated checker (axe) on every screen, and check contrast on all 12 theme colours.

**Desktop and tablet layout (designed).** Same features, styling and rules as mobile; only the layout changes. See the "Stack Desktop - Party Mode" page in the design.

| Width | Navigation | Content |
| --- | --- | --- |
| Under 768 px (phone) | Bottom bar (rules above) | Mobile screens as designed |
| 768–1023 px (tablet) | Left rail with icons only (72 px) | Single centered column, max 680 px |
| 1024 px and up (desktop) | Left rail, 232 px: logo, Home, Explore, Inbox (badge), Profile, yellow **Create a stack** button, your account at the bottom | Main column plus a right sidebar where listed below |

- **Stack page:** theme banner across the top with the emoji wallpaper and Back; the Stack card (max 680 px) overlaps the banner; a 300 px right sidebar stays in view while scrolling, holding Share, Remix and the Like / Save / Repost / Comments counts, the author card with Follow, and "More from {name}". The left rail shows on Stack pages on desktop (it's hidden on phones).
- **Profile:** Follow (visitor) and ⋯ in the header, tabs below, 3–4 tiles per row on tablet/desktop, tabs fitting without arrows, right-click opening the tile menu. Profile v2 supplies the phone visuals; a fuller desktop design pass is later.
- **Home:** feed column (max 640 px) with For you / Following at the top; the right sidebar holds People to follow.
- **Explore:** search bar, Trending as 3 cards across, Categories as a 4-column grid showing 8 tiles plus "More categories · 4 more" (phones show 6 plus 6).
- **Sheets become centered dialogs** (max 480 px wide) on tablet and desktop. The share sheet, sign-in, report and confirm sheets open as dialogs over the current page. The Create flow is a full page on every size (see Build handoff).
- **Hover:** cards and main buttons lift slightly with a deeper shadow (off with Reduce Motion). All page links are real links, so middle-click and Cmd/Ctrl-click open a new tab.
- **Document scroll:** pages scroll as normal documents on every size; the left rail stays fixed on desktop.

## Stack lifecycle at a glance

A Stack is private to its owner until Publish. After that, every saved change is live at once on the same link.

&#91;embedded content: Stack lifecycle · draft, three visibilities, edit, delete\]

| Moment | What the owner sees | What others see | Existing shared link |
| --- | --- | --- | --- |
| Drafting (Flow 1) | Draft in Profile › Drafts, autosaved | Nothing | None exists yet |
| Publish (Flow 1) | Published screen, Stack on profile | Depends on visibility, from that moment | Created: `/{handle}/{slug}` |
| Editing, not saved (Flow 2) | Edit draft in Drafts | The last saved version | Shows the last saved version |
| Publish an edit (Flow 2) | Updated Stack, no feed bump | New version on next load | Same link, new content, even if the title changed (D-1) |
| Public to Unlisted (Flow 2) | Pill shows Unlisted | Gone from profile, feeds and search | Still works |
| To Private (Flow 2) | Pill shows Private | Gone everywhere; saves and reposts hidden until it's visible again | Shows the unavailable page |
| Delete (Flow 2) | Gone | Gone | Shows the unavailable page |

## Flow 1: Create and publish a Stack

A signed-in user turns an idea into a published Stack in two steps: Build and Finalize. Nothing is visible to anyone else until Publish succeeds.

**Who and where.** Any signed-in user. Entry points: Create (+) in the nav bar; opening a draft from Profile › Drafts; Remix (see C-4). Signed-out users get the sign-in modal first and land on Build after signing in.

**Start (Agreed Nov 29).** Create opens directly into Build. The caret is in the title field ("Name your Stack", 60 characters, one line). Below it are the optional description (160 characters) and one empty selected numbered pick. Enter moves title → description → first pick. The title may stay empty while building; the preview uses "Untitled Stack" until Publish asks for a title. Progress reads "1/2 · Build". There are no separate Title or Description screens. Older drafts at those steps reopen on Build, with their content preserved.

**Step 1: Build.** The header has Exit, save status and Save draft, with two-step progress and the item count. The title, description and picks share one scrolling screen.

- **Format menu (the + by the current line):** Section, Numbered, Bulleted. There are no paragraphs, bold lines or other free text blocks (Agreed content rules).
- **Selected pick (Agreed Nov 29):** a white card with a 2px ink border, 16px radius and 4px offset shadow, ending just below Done. The toolbar and tags tray sit outside and below the card. Done deselects, dismisses the keyboard and never adds a pick.
- **Typing keys (Agreed Nov 29):** Enter in a nonempty heading moves to its subheading. Enter there focuses the end of the next existing pick in the same section, adding a pick only at that section's end. Enter on an empty pick removes it and dismisses selection. Enter in a section title focuses its first pick, creating one only if needed. Backspace on an empty pick removes it and focuses the previous pick's subheading if present, otherwise its heading; with no previous pick it focuses the description. Backspace on an empty subheading focuses that pick's heading. Backspace on an empty section title removes the heading and regroups its picks into the previous section or the ungrouped list. Tapping away prunes a blank pick, except while using its toolbar, tray or sheet. Phone return events must follow the same rules without storing line breaks. Undo (Q3, agreed Nov 29): the toolbar has an **Undo** button that brings back the last thing removed, a section heading (with its words and its picks back under it) or a pick; it's greyed out when there's nothing to bring back. There's no toast for these and no full edit history.
- **Toolbar (Agreed order):** Section, Numbered, Bulleted, Link, Tags, Location, Undo (Q3, Nov 29), then a hide chevron, below the selected card. Tags requires a selected pick. A selected section hides Tags and disables Link. There are no rich-text controls.
- **Tags tray:** shows the selected item, its tags, the 5 suggested tag groups, and a "Your own" field for a typed tag (up to 20 characters). Up to 3 tags per item; Price allows one value. At 3, the other tags dim and the field says "This item has 3 tags. Remove one to add another." A typed tag over 20 characters shows "N/20 · N over. Shorten it to add." and can't be added. Tapping a chosen tag removes it.
- **Link sheet:** Add link takes a URL (≤2,048) and an optional display name (≤40). A pick can have up to 2 links, each shown as its own button; at 2, Link says "A pick can have up to 2 links. Remove one to add another." A full web address (starting with https://, http:// or www.) written or pasted into a pick's heading or subheading also becomes one of its links once it's finished; a plain name such as "fuunji.jp" stays text (Agreed Nov 26). On save the line shows "Fetching link…" and then the page title and site icon. Proposed default: if fetching fails within 6 seconds, show the domain as the title. Edit link allows Remove. A URL without a scheme gets https:// added.
- **Location (Agreed Nov 29):** optional city for the whole Stack, up to 80 characters. Location is optional: a Stack never needs one to publish, and nothing asks for it. Location opens "Where is this Stack?" with one line, "Location shows under the title and helps people find it in search.", the city field, Save, Cancel and Remove when set. There's no place hint and no "It's not about a place" (agreed Nov 30). Saving shows "Location set to {city}", fills the toolbar button and adds a tappable city chip below the description. Storage (Q5, resolved Nov 30): Save sets `location` to the city and `is_place` to true; Remove (or saving an emptied field) clears `location` only. `is_place` stays for compatibility and nothing else shows it; Finalize has no place question.
- **Reorder (Agreed Nov 29; updated Nov 30):** press and hold a pick or a section heading for about 300ms, then drag vertically. While dragging, the rows it passes slide up or down to make room, so the list looks as it will after the drop, and a 3px pink line marks exactly where it will land. Moving more than 8px before the hold cancels drag for normal scrolling; Escape cancels a drag. Picks move across sections. **A section heading moves by itself** (agreed Nov 30): its picks never move with it, and the picks below a heading are its picks, so moving the heading changes which picks it holds. Auto-scroll near the edges, keep stable IDs, and a drop never selects the row. Alt+↑/↓ moves a focused pick one place, or a focused heading by itself one pick. A selected heading has ↑/↓ buttons that move it by itself past one pick (no whole-section swap); each fades (30%) only when no move is possible. There's no Edit menu, no trash control and no Finalize › Order.

- **Limits:** see Content rules. Each item has a heading and an optional subheading field. Counters appear at 80% of a field's limit; past it they turn red and say how many characters over, e.g. "heading 84/80 · 4 over". Text is never cut off or blocked while typing; publishing is blocked until it fits. Line breaks typed or pasted into any field become spaces. At 20 items, Add item reads "20 of 20 items · remove one to add another" and adding is blocked; at 5 sections, adding a section shows "A Stack can have up to 5 sections."
- **Finalize** in the fixed bottom bar goes to step 2. It is disabled until at least one pick has text. Prune empty picks on entry.

**Step 2: Finalize (Agreed Nov 29).** Opens the feed-card preview on cream. Only "2/2 · Finalize" is at the top. The fixed bottom bar occupies the same position as Build's Finalize button and holds outlined **‹ Edit** and black **Publish**. Edit returns to Build with all input kept.

- **Decided Nov 30:** Finalize opens on the feed card below, as the v4 handoff designs it. This replaces PR #69's Nov 29 decision that Preview shows only the opened Stack.
- **Preview:** theme colour and emoji wallpaper appear on the card's band and picks badge; the rest of Finalize stays cream. Show the author, title, description, optional city, picks, links, tags and the caption "This is how your Stack looks in feeds". See all / Show less expands the same card without navigation. The card shows the feed card's number of picks before See all, 5 (Q10, agreed Nov 30). Preview actions must not write social activity for an unpublished draft.
- **Settings menu:** a three-tab bar for Theme, Privacy and Category shows current values. A panel rises directly above the bar, shares its border and overlaps the lower card under a light scrim. Close with Done, the active tab, scrim or Escape. Use the handoff's reveal/swap motion and disable it with Reduce Motion. Center the bar between the caption and bottom actions for a short card; pin it above the bottom actions for long content.
- **Theme:** six colours and twelve emoji in two horizontally scrolling rows. Keep title-based suggestions and saved explicit choices; only the preview band and badge change.
- **Privacy:** Public by default, Unlisted and Private with the existing explanations. Edit choices remain draft-only until Publish succeeds. The independent Stack settings sheet still applies visibility immediately.
- **Category:** optional, up to two of the twelve platform categories, as compact text-only pills in two sideways-scrolling rows. Selected pills use their category colour with an ink outline. At two, dim the rest; tapping a third explains that one must be removed first. The tab shows None or the first category's first word plus +1. Categories still feed Explore and search.

**Publish.** To publish, a Stack needs only a title, at least one pick, and nothing over a content-rule limit (Agreed Nov 27). The theme always has one selected; the city and the categories are optional. In order, the checks are:

1. Any content-rule problem: Publish appears faded at 40% but remains tappable to explain the first problem in a toast, with "(+N more)" when needed. Build retains its red counters and field errors. Keep existing content validation, including empty titled sections and the city limit. Remove the red Finalize error box.
2. No title: a sheet asks for one; Publish in the sheet is disabled until it has text.
3. Send to the server after the draft is safely saved. On success show Published. On failure keep all work and the existing retry/recovery path. A lost response must use the shipped publish-status check; while status is unknown, keep editing closed and offer Check again. Do not claim the work is still a draft until the server confirms that outcome. See the v4 plan for the source conflict with the prototype failure sheet.

Publish looks faded while check 1 fails and explains the problem on tap. An empty title alone opens the existing title sheet.

**Published screen (Agreed Nov 29).** Confirms "Your Stack is live" and offers **Share your Stack** (Flow 4), **Start another stack** (fresh Build with the caret in the title and one empty selected pick), and **Done** (Profile › Stacks). Newly published Stacks follow the existing profile ordering; publishing an edit preserves its position. Both new publication and editing use this screen. Creating a fresh empty editor must not create a server draft. Publishing consumes the corresponding draft only after confirmed success.

**What is saved and when.**

- Agreed (C-2): from the first character typed, the work is autosaved to a server-side draft about 1 second after each change. The status reads "Saving…", then "Saved just now"; if saving fails it reads "Not saved · Retry".
- **Close (X):** with no content, leave without a draft. With content, keep the draft, go to Profile › Drafts, toast "Draft saved".
- **Refresh or closing the tab:** reopening `/drafts/{id}` restores the draft at the step it reached. Anything typed in the last second before closing may be lost; show the browser's leave warning only while a save is pending.
- **Visibility to others:** none until Publish. After Publish: Public appears at once on the profile, in followers' Following feed, in For you, Explore and search; Unlisted only by link; Private only to the owner.

**Test examples.**

- Create "Late-night tacos in CDMX" with three numbered picks, set Location to "CDMX", leave categories empty and publish. Expect a live Stack in the applicable profile list and followers' feeds. Repeat with no city: publishing still succeeds.
- Type A, B, C. Enter in A's heading focuses A's subheading; Enter again focuses B without adding a pick.
- Skip the title, add one pick, tap Publish. Expect the title sheet; Publish there stays disabled until a title is typed.
- Type 3 picks, refresh the page. Expect the same 3 picks back from Drafts, at the Build step.
- Try to add a fourth tag to a pick. Expect it to be dimmed and not selectable.

## Flow 2: Change a published Stack (edit, visibility, delete)

The owner can edit, change visibility or delete a Stack at any time. Saved edits are live everywhere at once, including on links already shared.

**Who and where.** The owner only. Entry points:

- On their own Stack detail, the visibility pill ("Public ▾") opens the Stack settings sheet.
- A saved edit draft in Profile › Drafts reopens the editor with those edits.

**Stack settings sheet.** Title of the Stack; **Edit stack**; "Who can see this stack?" with Public, Unlisted and Private; **Delete stack**.

### Edit

**Edit stack (Agreed Nov 29).** Editing mirrors creation: Build → Finalize → **Publish**. Load published content, location, links and tags on Build with "Editing a published stack" and "No changes yet" / "Unsaved changes". Finalize starts from the saved theme, privacy and categories. Publish validates the same rules and atomically applies the owner's changes to the existing Stack and slug, then shows Published. It does not resurface the Stack in feeds or change profile order. Only title, description or pick changes mark it Updated; metadata-only changes do not. Save, Save changes, Save & exit, Save & share and Share update are removed from the editor. The note sheet, seven-day cooldown and update-note banners are removed. Previously stored activity and sort timestamps must not be rewritten merely to remove this feature. Conflict confirmation is required before replacing a newer version; see the v4 plan's implementation prerequisites.

**Backing out.** Closing an edit opened from the Stack page with no changes returns to that Stack page. Closing with changes keeps an owner-only edit draft. Profile v2 shows it as an ordinary Draft tile; opening it from Profile › Drafts and exiting returns to Drafts. Preserve the create-flow save/error/history behavior, with Profile-entry draft return copy "Draft saved". The published Stack does not change until Publish succeeds. Refreshing restores the edit draft (same autosave as Flow 1).

**What other people see after a save.**

- The shared link and in-app detail show the new version on their next load. Proposed default: a visitor with the page open sees the old version until they reload; no live push.
- Likes, saves, comments, reposts and remix counts stay with the Stack.
- If the title changes, the link does not; the slug stays as it was at first publish (Agreed, D-1).

**Loading and error states (designed).** One rule across the app: never lose the user's work, say plainly what failed, and offer one retry.

- **Loading.** Feed and Stack detail show gray placeholder cards (skeletons) in the shape of the real content until it arrives. The Back button stays usable while a Stack loads.
- **Video rendering.** Tapping TikTok, Reels or Save video shows "Making your video… N%" with a progress bar in the share sheet. If it fails: "Couldn't make the video. Check your connection and try again." with Try again. The sheet stays open.
- **Autosave fails.** The editor's status turns into a red "Not saved · Retry" pill. Edits stay on the device; tapping it retries. Autosave keeps retrying on its own when the connection returns.
- **Publish fails.** A sheet: "Couldn't publish. Your stack is safe as a draft. Check your connection and try again." with Try again and Keep editing. Saving changes to a published Stack uses the same sheet with "Couldn't save your changes. Your edits are safe here."
- **Two devices.** Saving checks the version the edit started from. If the live Stack changed since then: "This stack changed on another device. You edited it somewhere else after you started here. Saving now replaces that version with this one." with Replace with my version and Cancel and keep editing. Last save wins only after this confirmation.
- **Prototype only.** Settings has a "Prototype only · Network" switch (Normal, Slow, Offline, Edited elsewhere) to preview these states. It is not part of the product.

### Change visibility

Tapping a different option applies at once and closes the sheet.

| Change | Toast (Agreed copy) | Effect |
| --- | --- | --- |
| To Public | Now public | Appears on the profile, in feeds, Explore and search. Proposed default: it does not count as a new post in feeds. |
| To Unlisted | Now unlisted · anyone with the link can view | Removed from the profile, feeds, Explore and search within one refresh. Links keep working. |
| To Private | Now private · shared links no longer work | Links show the unavailable page (Flow 3). Other people's saves and reposts are hidden, not deleted, and return if it's made Public or Unlisted again. |

When the user tries to share a Private Stack from anywhere, the settings sheet opens instead, with the note "This stack is private. Make it public or unlisted to share it."

### Delete

**Delete stack** changes to "Tap again to delete" on the first tap; the second tap deletes. If the user is on that Stack's detail, they go back one screen. Toast "Stack deleted". The Stack disappears from the profile (including profile pins), feeds, search, other people's Saved and Reposts. Profile v2 also offers confirmed Delete stack from a tile action sheet and confirmed bulk Delete N; bulk deletion is atomic (all or nothing). Its link shows the unavailable page.

Drafts are deleted from Profile › Drafts by press and hold › Delete draft, or Select drafts › Delete N, after confirmation (Profile v2). Deleting an edit draft leaves the live Stack unchanged. Bulk deletion is all or nothing.

**Test examples.**

- Edit a Public Stack's third pick, Finalize, Publish. A visitor reloading the shared link sees the new text. The Stack and its surviving picks keep their IDs and the Stack keeps its profile/feed position.
- Change only theme, privacy or categories on Finalize and Publish. The shared link shows the new choices, Updated is not added, and Published offers Share your Stack, Start another stack and Done.
- Make a Stack Private. Its link in a signed-out browser shows the unavailable page, and it is gone from Explore search.
- Edit, then close without saving. The live Stack is unchanged and Profile › Drafts shows the unpublished edit as an ordinary Draft tile.

## Flow 3: Open a Stack as a visitor (shared link or in-app)

A Stack link, for example `stack.app/renata.diaz/mexico-city-bars`, always shows the latest saved version of the Stack, if the viewer is allowed to see it.

**Who and where.** Anyone, signed in or not. Entry points: a link in a bio, caption, message or browser; tapping a card in Home, Explore, search, a profile, Saved, Reposts or Inbox.

**Which layout (Agreed, D-4).** Signed-out visitors and anyone arriving from outside the app get the **link page** layout from the share design. Signed-in users and in-app taps get the **Stack detail** layout. Both read the same data at the same URL.

### Link page (web, signed out)

1. Header in the Stack's theme: emoji, colour, title, author name and handle, description, "N picks".
2. No tag filter (removed Dec 4, owner); each pick shows its tags as plain labels.
3. Picks in order with section labels, number, name, note and first tag. A pick with a link is a tappable row that opens its first link in a new tab; a pick without one shows "No link".
4. Footer "made with stack" links to Home.

Unlisted Stacks show "Unlisted: only people with this link can open the page." Unlisted and Private pages are marked noindex. Link preview image (designed; the share sheet's Link page tab has a "Link page / In a text" switch to see it): a 1200×630 image in the Stack's theme colour with the emoji wallpaper, the big emoji, a "N picks" badge, the title (2 lines max), the author's avatar and handle, and the stack. wordmark. The link title is "{emoji} {title}"; the link description is the Stack's description, or "N picks by @handle" when there is none. No pick names appear in the preview, so people open the link to see them. Public and Unlisted links get the same preview (anyone holding the link can open the page anyway). Private or deleted Stacks get a plain stack. image with "This stack isn't available" and no title. The image is regenerated when the title, emoji or theme changes, and its URL carries the Stack's version so chat apps don't keep a stale copy. Profile links use the same layout: photo, name, handle and Public stack count. Every preview of a Stack (video frames, link page, link image) keeps the original's text weights: pick text is regular except words the author made bold, subheadings are regular, and handles are regular.

### Stack detail (app)

- **Top:** Back. The owner sees the visibility pill (Flow 2); everyone else sees a ⋯ button with Report this stack and Block @handle (Flow 8).
- **Header strip:** emoji wallpaper in the theme colour, "🍸 7 picks", title, author (opens their profile) with Follow / Following, and the description.
- **Tag filter:** removed (owner, Dec 4). Tags on picks are labels, not buttons.
- **Each pick** shows all its tags (Agreed: full tags only in the expanded view), on their own row under the note with no "___ says" (Dec 4). No buttons on a pick: the bucket-list Pin went with buckets (Nov 30) and the Send button too (owner, Dec 4). Tags are 22 px pills with an ink border in their group's colours, the same on the feed (Dec 4):
- **Bottom bar** (handoff, Dec 4): the feed card's 💬 (count) · ♡ (count) · 🔖 (count) · ↻ (count), then Remix (non-owners only, when the owner allows it; Flow 8), then Share (icon only). Comments opens a panel with the thread, "No comments yet · Share a tip, a favorite, or what you'd add." when empty, and an input with Post.
- Opening a notification scrolls to that pick and highlights it briefly.

### Access rules

| Situation | What the visitor sees |
| --- | --- |
| Public or Unlisted | The Stack. |
| Private, viewer is not the owner | Unavailable page: "This stack isn't available. It may be private or deleted." with a link to the owner's profile if that is visible. In-app taps show the toast "This stack is private. Only its owner can view it." |
| Deleted | Same unavailable page (Proposed default; one message, so privacy isn't revealed). |
| Owner blocked the viewer, or viewer blocked the owner | Unavailable page. |
| Owner opens their own link | Stack detail with owner controls, at any visibility. |
| Old username after a username change | Redirect to the same Stack at the new username (Agreed, D-1). A title change never changes the link. |
| Private again made Public or Unlisted | The same link works again. |

Visiting never requires an account. Every action that writes data triggers the sign-in modal, then completes (Global rules).

**Test examples.**

- In a signed-out browser, open an Unlisted Stack's link. Expect the link page with the Unlisted note; the Stack is not in Explore or on the owner's profile.
- On the link page, tap the "Late night" chip in a 7-pick Stack where 2 picks have it. Expect "2 of 7 picks".
- Make a Stack Private, then open its old link. Expect the unavailable page with no title or content shown.

## Flow 4: Share a Stack (images or a link) — replaced Dec 6

The full design is the Dec 6 sharing handoff: [`project/party-mode/sharing-dec6/README.md`](../project/party-mode/sharing-dec6/README.md), with its screenshots, the real 1080×1920 sample images and the design canvas. It replaces the Reels/TikTok video: images replace the video, and there is no MP4. Sharing never changes the Stack or its visibility.

**Who and where.** Anyone who can see a Public or Invite Only Stack. Share is on feed, Explore and Stack page cards. For your own Private Stack, Share offers to make it shareable instead.

**Share sheet.** It has two tabs, **📸 Images** (where it opens) and **🔗 Link**, and × closes it. There is no "In a text" preview: a texted link shows the page's Open Graph tags.

**Images.**
- **The images.** Every image is the same card, as if screenshotted while it scrolls: the feed card's header band ("{emoji} N picks", time since publishing), the author, the title and the description on image 1 only, then every pick with all its tags and no link arrows.
- **Cuts.** An image may end mid-pick, under a line of text or a row of tags, but never right under a section title. There is no page cap.
- **Footer and tagline.** The last image ends with the counts bar and the tagline "Make your own Stack at stack.app" (placeholder name). The others have a blank footer.
- **Size and safe zones.** Images are 1080×1920 PNGs named `{slug}-{n}.png`. The preview's safe zones are never exported.
- **Caption and buttons.** **Copy caption**, then **Share…** (the system share sheet with all the images; it downloads them where file sharing isn't supported) and **Save N images**.

**Link.**
- A browser-frame preview of the link page.
- The URL with **Copy**, plus **Open page**. (Add to bio was removed, owner, Dec 6.)
- Invite Only Stacks show "🔗 Invite Only: only people with this link can open the page." (owner, Dec 6: the app's word, not "Unlisted").

**Link page.**
- **Signed out:** the Stack fully expanded on its theme: every pick with its tags and link chips (Dec 10; a round ↗ before), then comments collapsed at the end (read only).
- **The bucket-list button.** Under the card is "🪣 Save these picks to your bucket list". It asks the visitor to sign in or create a free account ("Sign in or create a free account to save these picks to your bucket list."), then opens the Stack choosing picks (owner, Dec 6). Then "made with stack."
- **Signed in:** people who open a link see the normal Stack page.
- **Private or deleted Stacks** keep "This stack isn't available".

**What is saved.** Nothing about the Stack.

**Test examples.**
- **Mexico City Bars (7 picks)** makes 3 images. Image 1 ends under Baltra Bar's tags, image 2 ends on "07 Salón Cielito Lindo", and image 3 starts with that pick's note and is a short card.
- **Your own Private Stack:** tap Share and expect the offer to make it shareable, not the share sheet.

## Flow 5: Discover Stacks (Home feed, Explore, search)

Home is where people see what to do next and what friends posted. Explore is where they find new Stacks and people. Both show Public Stacks only.

**Who and where.** Anyone. Home is the default screen; Explore is the second nav item.

### Home, top to bottom (Agreed order)

1. **Header:** "stack" wordmark and, signed in, **✅ N done**, which shows your done history (done items by month; untick or ✕); its label then reads **✅ Buckets** to go back (Flows 6 and 7, Dec 4).
2. **Bucket list** (signed in only; owner, Dec 4): "✅ Bucket list", "N to do · N done", a progress bar, then one sideways-scrolling row of bucket tiles with **＋ New bucket** last; with no buckets and nothing done, just the small ＋ New bucket square with how to add picks beside it (owner, Dec 6).
3. **Stacks:** the feed, with a **For you | Following** toggle beside the heading (replacing the For you ▾ menu, Dec 4).

**For you.** Public Stacks from everyone, newest first by the existing publish chronology; edits do not resurface Stacks (Agreed Nov 29). **Following.** Public Stacks from people the user follows, plus their reposts ("Renata reposted" with the repost note), newest first. Following is empty for signed-out users and new users: "Nothing here yet · Follow people whose taste you trust and their stacks land here." with **Find people** (opens Explore). Proposed default: load 20 cards at a time with infinite scroll.

**Feed card (Agreed: preview matches the detail layout).**

- Theme header strip with emoji wallpaper and "🍸 7 picks" on the right; no time (owner, Dec 4: as on the Stack page).
- Author row (opens their profile) with Follow / Following.
- Title and description.
- The picks in the Stack page's style, each with its first tag as a pill (no "___ says", Dec 4), up to a height limit of 515 px: the card stops on the last whole line of text that fits (never through a line) with "… See all →" at the end of that line. A card that fits shows in full.
- The action bar (handoff, Dec 4): 💬 · ♡ · 🔖 · ↻ · Share, evenly spaced, with counts on all but Share (the curved arrow, no word).

Tapping the card body or "… See all" opens the Stack detail. **Like** toggles and changes the count. **Save** toggles and adds the Stack to Profile › Saved. **Repost** opens the repost sheet: **Repost** ("Add to your Reposts tab") or **Repost with a note** ("What makes this one good?"), then **Repost**. If already reposted, the sheet says "You reposted this" and offers **Undo repost**. **Share** opens Flow 4.

**Comments on cards.** 💬 opens a Comments sheet over the feed (handoff, Dec 4): Comments and **Done**, "on {title}", the thread with replies, and "Add a comment" with **Post** (also Enter); a new comment lands at the bottom and the 💬 count goes up. Signed out, Post closes the sheet and opens sign-in ("Sign in to comment."). Post is faded while empty. Comments are up to 150 characters on the feed and the Stack page (owner, Dec 8; Dec 4 had raised it to 500). Comments already longer stay as they are. Deleting (designed): your own comment has a trash button; the Stack's owner gets a trash button on every comment on their Stack (next to the report flag on others' comments). Tapping it turns the comment into an inline confirm, "Delete your comment?" or "Remove @handle's comment? They won't be notified. You can also report it.", with Delete/Remove and Cancel. After deleting, the comment disappears, the count drops, and a "Comment deleted / Comment removed · Undo" bar shows for 5 seconds. After that it's gone for good. No placeholder is left, since comments have no replies in v1.

### Explore

- **Search bar** "Search bars, books, gear, people…". Typing then submitting runs a search. While there's a search term or a category is open, a round **Back** button sits to the left of the search bar (no Cancel button on the right); Back clears the search and returns to Explore at the same place on the page, with the same categories open (Agreed Nov 28). The phone's back gesture does the same, even while a search or category is still loading.
- **Recent searches** (Agreed Nov 28, instead of a list on the page, like Google): tapping the search bar drops down up to 5 recent searches, newest first, each removable with ×, plus **Clear**. Typing narrows them to the ones containing what's typed. Tapping one runs it.
- **With no search:** topic chips (the first 6 categories, then a dashed "More categories" chip that opens the full grid and scrolls to it); 🔥 Trending this week (4 most-liked Public Stacks, not the user's own); Categories (6 tiles shown first (Food & Drink, Travel & Places, Art & Design, Technology, Learning, Home & Living), then a "More categories · 6 more" button that reveals the other 6 (Style & Shopping, Entertainment & Culture, Health & Wellness, Business & Money, Sports & Outdoors, Games & Hobbies) and turns into "Fewer categories", each showing two sample titles, or "Nothing here yet · Be the first to add one"); Recently added (4 newest Public Stacks).
- **Search results:** Public Stacks whose title, city, author name, handle or categories contain the term (so "outdoors" finds Sports & Outdoors), shown as feed cards with "N stacks". With no matches: "No results for “term” · Try a different word, or browse a topic instead." Tapping a topic chip or category tile shows only that category's Public Stacks (Agreed Nov 27: the Stacks whose author picked it in Finalize, not a text search for its name), under the category's emoji and name. An empty category says "Nothing in {category} yet".

**Saved.** Likes, saves, reposts, follows and comments save straight away. Recent searches are stored per user (signed out: on the device only). Pull to refresh reloads the feed. Going back to the feed (the back swipe or Back on a Stack) returns to the same place in it, with the same Stacks loaded; opening it from the bottom bar or a link starts at the top (Agreed Nov 28). Proposed default: Explore lists refresh on each visit.

**Test examples.**

- Follow Renata, who reposted a Stack with a note. Expect the repost in Following with "Renata reposted" and the note.
- An Unlisted Stack by someone the user follows must not appear in Following, For you, Trending, Categories, Recently added or search (see C-5).
- Search "mezcal" with no matches. Expect the no-results message and the term added to Recent searches.

## Flows 6 and 7: Buckets (back Dec 4)

The bucket list is back in a simpler form (owner, Dec 4; it reverses the Nov 30 removal): no statuses, times or per-pick Pin button. Each bucket item is **to do** or **done**. The model, decisions, plan and checks are in `docs/party-mode-build-plan.md` › Phase 4; the screens are the handoff "Buckets: bucket list, bucket tiles, bucket page" (Dec 4).

- **Buckets:** name (≤40), emoji, one of the 6 theme colours, and who can see it: Public (on your profile; anyone can open it), Invite Only (anyone with the link) or Private (only you; the default). Address `/{handle}/buckets/{slug}`. Newest first. **Unsorted** is a built-in Private bucket that shows only when it has items; deleting a bucket moves its items there.
- **Adding picks (Stack page):** the bottom bar's 🔖 asks: **Save Stack** (or Unsave) or **Choose picks for my bucket list** (select mode: tick picks, then Add N to bucket list). Press and hold a pick (450 ms; right-click or the context-menu key too): Add to bucket list or Change bucket, Select more picks, Remove from bucket list. A choose-bucket sheet picks the bucket (or makes a Private one inline). A pick is in at most one bucket; adding it again moves it. Picks you've added show a small 🪣 under their number. The feed card's 🔖 still just saves the Stack. Signed out, all of this opens sign-in first.
- **An item** keeps a copy of the pick from when it was added (shown even if the author edits it). A pick removed from its Stack shows "No longer in this Stack"; a deleted or unavailable Stack, "Stack no longer available". Others never see anything of a Stack they can't open (just the heading, no link).
- **Bucket page:** a header band in the bucket's colour (Back; for the owner, "{visibility} · Edit" and copy link), progress, **To do** and **Done** cards; the owner ticks and removes, visitors only look. Private, deleted or not allowed: "Not available".
- **Where they show:** Home's Bucket list row (Flow 5); Profile › Buckets, a 3-column grid with New bucket last for the owner; on someone else's profile, a Buckets tab when they have Public buckets (Flow 8).
- **New / Edit bucket sheet:** name, emoji (16), colour (6), who can see it; when editing also the items (reorder within To do or Done, remove), the link, and Delete bucket (tap twice).

## Flow 8: Profiles, remix and settings

A user's own profile shows everything they own. Everyone else sees the public profile: the other-user layout with Public content only (Agreed). There is no switch between the two.

### Own profile

**Who and where.** The signed-in owner, from Profile in the nav bar. Signed out, the tab shows "Sign in to see your profile · Create a free account to save your lists, follow people, and track your remixes." with **Sign in / Create account**.

- **Top bar (Profile v2, Agreed Nov 30; built):** stack. wordmark and a ⋯ circle. The profile menu contains Edit profile and Share profile; Account and sign-in; Allow others to remix your stacks, Show stack and follower counts (both switches) and Blocked accounts; then a separate red Log out button. Notifications, Help center and Terms stay out of the menu until they have real destinations (decided Dec 1).
- **Header:** photo, name, @handle, Stack count (all owned published Stacks for the owner; Public only for visitors), follower and following counts, bio. The counts show only when the owner turns on Show stack and follower counts (off by default; off hides all three from everyone, the owner included). Singular forms read "1 Stack" and "1 Follower". No Edit profile or Connect button and no Asking card.
- **Tabs:** Stacks ▾, Buckets (owner only; the grid of bucket tiles from Dec 4, Flows 6 and 7), Saved, Reposts, Drafts ▾ (no count), Connect. Someone else's profile: Stacks, Buckets (only when they have Public buckets; Dec 4) and Connect. The pill bar scrolls with edge fades and ‹/› arrows; tapped tabs slide into view. Switching tabs closes menus and ends Select/Move.
- **Stacks:** two tiles per row on phones, up to 3 Public pins first in the owner's pin order, then first-published date newest first. Edits do not change order. Public pins automatically disappear when a Stack becomes Private, Invite Only or deleted. Existing eligible featured Stack becomes pin 1; caption and Feature sheet retire.
- **Stacks ▾:** Public (default, count), Private & Invite Only (count), Show as list/grid, Select stacks. The private list reads 🔒 Private ▾ and explains that only the owner sees the list and anyone with an Invite Only link can view that Stack. Use Private/Invite Only tile labels. No Reorder or Manage stacks entry (Manage stacks retired Dec 3).
- **Tile actions:** hold ~450ms, right-click or keyboard More actions opens Move (pinned only), Pin to top/Unpin (Public only, max 3), Share and confirmed Delete stack. Move drags only pins; Done persists their order. New pins append; a fourth shows "You can pin up to 3. Unpin one first."
- **Select:** select current Stacks visibility list or Drafts; check tiles, Select all/Deselect all, Delete N and confirm. With a search, Select all selects matching results only, including below the fold (user decision at integration). Delete is all or nothing; failure keeps selection and says "Couldn't delete. Try again." The red Delete bar temporarily replaces bottom navigation during Select (user decision at integration); exiting restores the existing fixed nav.
- **Drafts:** same tiles/list, Draft badge, title or Untitled Stack, line count/No items yet and Edited time, newest edited first. Edit drafts of live Stacks are ordinary Draft tiles. Tapping deliberately opens Build with existing content, IDs and edit base version; refresh/direct-link saved-step recovery remains intact. Exit returns to Drafts. Hold offers Edit/Delete draft. Drafts ▾ offers layout and Select drafts.
- **Saved, Reposts:** matching tiles. Saved bookmark unsaves with "Removed from Saved" without opening. Repost tiles show maker @handle without the note.
- **Search:** Stacks and Saved show search above the tiles when the current unfiltered list has >6 items. Search matches titles and pick text; clear on tab switch. Hide in Move and for visitors. List/grid preference is per device and per tab (Stacks/Drafts).
- **Keyboard:** focused tile shows a ⋯ labelled "More actions for {title}"; Enter/Space opens tile, Menu or Shift+F10 opens the menu. Saved bookmark is an independently accessible button. Preserve focus and Reduce Motion.
- **Desktop/tablet:** 3–4 tiles per row, tabs fitting without arrows, header ⋯ at right, right-click tile menu; fuller design pass later.
- **Connect:** actual profile links (each opens in a new tab) with owner Edit links and no Message button. With no links, the owner sees No links yet and Edit links, and a visitor sees No links yet (decided Dec 3).

See the [Profile v2 implementation plan](profile-v2-plan.md) for source reconciliation, missing real settings foundations, permission checks, migrations and safe retirement order.

### Public profile: what everyone else sees (Agreed)

Anyone other than the owner opening `/{handle}` gets Public Stacks only (Public pins first, then first publication), the Public Stack count and the follower counts only if the owner shows them. Tabs are Stacks and Connect. No private titles, previews, counts, Drafts, Saved, Reposts tab, owner dropdown, hold actions, search or Select, and no retired featured-Stack id or caption in the page's data. Handle redirects, signed-out behavior and bilateral blocking remain enforced.

### Another user's profile

The owner's visitor view (Agreed Dec 3, replacing screenshots 26–29): a Back pill and ⋯ (More options) in the top bar, no wordmark; the photo, then the name with a small pink **Follow** pill on the right (Following looks as it does on the feed), the handle, the permitted counts and the bio; tabs **Stacks** and **Connect** as two equal halves; Stack tiles in the owner's visual style with Public-only data and the date. Follow requires sign-in, then follows. No Connect button, Reposts tab, visitor search box or tile save button. The new bottom navigation look in that design is a later change.

**Profile menu (⋯).** Owner uses the menu above. Visitors see Share profile and Block; **Report** joins them when reporting is built (its own step, Dec 3). Share profile opens the existing Copy link/Share/Save image/More card; account settings and logout belong in the owner's profile menu. Block keeps its existing confirmation, unfollows both ways and returns Home; a late answer after the confirm was dismissed changes nothing on screen. Reporting follows the flow below once built.

### Edit profile and Edit links

- **Edit profile:** photo, name, username, bio, "Show followers and following" (stack count always shows). **Cancel** discards; **Save** validates the username (unique, allowed characters) and saves. Changing the username moves every Stack URL to the new username; old URLs redirect, and the old username stays reserved to this account (Agreed, D-1). The sheet should say so before saving (Proposed default).
- **Edit links:** X, Instagram, TikTok, Facebook (handles; a pasted full URL is reduced to the handle), email, a custom link type (Newsletter, Bookings, Website, Shop, Portfolio, Podcast) with its URL, and up to two featured websites with titles. Only filled links show. **Cancel** / **Save**. "Reset prototype data" is removed from the product (Agreed); developers may keep it in test builds only.

**Profile photo (designed).** Tapping the photo or "Add photo / Change photo" in Edit profile opens a sheet: **Choose from library**, **Take photo**, **Remove photo** (only when there is one), and Cancel, with the note "JPG, PNG or HEIC, up to 10 MB. Your photo is public on your profile." A chosen image opens **Move and scale**: a circle guide, drag to reposition, a zoom slider (1–3×), **Cancel** and **Use photo**. Use photo saves a 400×400 square crop into the Edit profile draft; it goes live only when the user taps **Save**. Files over 10 MB or unreadable images show a toast and change nothing.

### Reporting (designed)

Anyone signed in can report a Stack, a comment or an account. Signed-out users get the sign-in sheet first.

- **Entry points:** a ⋯ button at the top of someone else's Stack opens "Report this stack" and "Block @handle". Each comment that isn't your own has a small flag button. Another user's ⋯ profile menu has **Report** next to Block.
- **Report sheet:** "Report this stack / comment / account", the item and "@handle won't know who reported it.", and one reason: Spam or scam; Harassment or hate; Nudity or sexual content; Violence or dangerous acts; False or misleading; Copyright or trademark; Something else. Details are optional (up to 500 characters) except for Something else, where they're required. **Send report** is disabled until the form is complete.
- **After sending:** "Thanks for telling us. We review reports within 24 hours and you'll get an Inbox update. @handle won't know it was you." with **Also block @handle** and **Done**.
- **Reporting the same thing again** shows "You already reported this. We're reviewing it."
- **What changes:** reporting doesn't hide the content for the reporter (Proposed default); blocking does. Review outcomes and moderation tools are out of scope for v1.

### Remix

**Replaced Dec 5 (owner): there is no Remix.** You can duplicate your own Stacks instead (Stack page ⋯ › Duplicate, or press and hold a Stack on your profile): the editor opens on Build with a copy titled "{title} (copy)", saved as a draft once you change something, published as an independent Stack. The Remix button and the "Allow others to remix your stacks" switch are gone. The text below is kept for the record.

Agreed: a remix starts with a freshly suggested theme, not the original's. Entry point (Agreed, C-4): a yellow **Remix** pill with the remix count in the Stack detail bottom bar. It opens a sheet ("Remix “Mexico City Bars”": copies picks, notes, links and tags; shows "Remixed from"; later changes to the original won't affect it) with **Start remix** and **Not now**. The new Stack shows a "🔀 Remixed from {title} by {author}" line under the author that opens the original, or reads "no longer available" when the viewer can't open it.

1. Available on Public and Unlisted Stacks whose owner allows remixing (Settings toggle), and never on one's own Stack.
2. Opens the editor at Build with the original's sections, picks, tags and category tags, title "{title} (remix)", a new suggested theme, and remixedFrom set.
3. Nothing is saved until the user edits (it then autosaves as a draft). Publishing creates an independent Stack; later edits to the original don't flow into it.
4. The original's remix count goes up and its owner gets an Activity item on publish, not on opening the editor (Agreed, C-7).

### Settings and privacy

**Settings pack (Dec 28; built, pages PR):** /settings, from the ⋯ on your own profile and the sidebar's Settings row: Account (Account and sign-in with Delete account inside, Notifications), Privacy (remix switch, Blocked accounts), Appearance, Support (Help center, Terms and privacy; Email us jay@tundra-app.com), Admin (Reports inbox, admins only), Log out. Show stack and follower counts lives in Edit profile. Notifications and Delete account follow in their own PRs. Notifications (settings PR 3): the page saves each choice at once to public.notification_settings (no row = the pack's defaults); the row keeps its clock until push and email really send. No Activity emails (Javonie, Dec 28: Tundra won't email activity). Dec 29 (Javonie): no push, since Tundra is a web app; News from Tundra is hidden until there's news to send (its saved choice stays); the six type switches, all on by default, decide what adds to the Inbox badge, while everything still shows unread in the Inbox list. Comments covers replies and mentions, Likes covers comment likes, Saves covers items saved from your Stacks (20270122000000_notification_badge). The text below is the earlier design, kept for the record.

Reached from the ⋯ profile menu (Profile v2). Edit profile; Account and sign-in (renamed from "Email and password", Agreed D-8: shows the account email and linked sign-in methods); **Allow others to remix your stacks** (shown as "fork" in the mockup; rename to remix); Blocked accounts (list with **Unblock**; empty: "You haven't blocked anyone. Block someone from the share menu on their profile."); Help center and Terms and privacy policy (designed, in-app screens; the same pages also live on the web at stack.app/help and stack.app/terms so they work signed out). Help center: "How can we help?", a search box (searches every question and answer, shows "N answers", or "No answers for …" when empty), topic chips (Basics, Sharing, Remix, Account, Safety), questions that expand on tap, a "Still stuck?" card with Email support@stack.app (reply within 2 business days), and links to Terms and Privacy. Terms and privacy: a Terms / Privacy switch, title, last-updated date, a short intro, "On this page" links that jump to each numbered section, and legal@stack.app at the end. The prototype wording is placeholder and must be replaced with lawyer-reviewed text before launch. The sign-in sheet's "Terms" and "Privacy Policy" words are links to these pages. **Log out** (back to Home, signed out, toast "Logged out").

**Delete account (Agreed, designed).** Settings › Account and sign-in › Danger zone › **Delete account** ("Removes your profile and stacks after 30 days").

- **Confirm sheet:** "Delete your account?", a 30-day grace period, and what will be permanently deleted: profile, photo and username; all Stacks and drafts; comments, likes, saves, reposts and messages. A note explains that remixes stay theirs without linking back to you. The user types their @handle to enable **Delete my account**; **Cancel** closes.
- **On delete:** signed out at once, toast "Account scheduled for deletion. Sign in within 30 days to keep it." From that moment, the profile and Stacks are hidden from everyone (links show the unavailable page), and the user's comments disappear.
- **Signing in during the 30 days** shows "Keep your account?" with the deletion date, **Keep my account** (everything comes back as it was) and **Continue deleting and sign out**.
- **After 30 days:** everything is erased for good. Proposed default: the username stays reserved for 90 days, then becomes available.
- The Privacy Policy and Help center point to this setting.

**Notification settings (Agreed, designed).** Settings › Account › **Notifications** (the row shows a summary: "Push on", "Daily email", "Weekly email" or "Off"). Everything always appears in Inbox; these settings only control what also goes to the phone or email.

- **Push notifications:** one switch, off by default. Sent right away for the types switched on below. While off, a note explains that on iPhone, Stack must first be added to the Home Screen (Share › Add to Home Screen), because iPhone Safari only allows web push for Home Screen apps. Turning it on asks the browser for permission; if the user declines, the switch goes back to off with a toast.
- **Activity emails:** dropped (Javonie, Dec 28: Tundra won't email activity). Was: Off / Daily / Weekly (default Weekly). One digest email of everything new for the types switched on; Daily is sent each evening, Weekly on Sunday, and nothing is sent when there's nothing new.
- **News from Stack:** product-news emails, off by default.
- **What to notify me about** (applies to push and email): Comments, Messages, New followers, Remixes and Likes are on by default; Reposts and Saves are off by default (Agreed).
- **Always sent, can't be turned off:** sign-in codes, account emails (like deletion) and safety emails.
- Every email has a one-tap unsubscribe link that turns off that email type.

**Manage stacks: retired by Profile v2 (Dec 3).** The screen and its links are gone. An old `/settings/stacks` link opens the matching profile list in its place: Drafts for `?filter=drafts`, Private & Invite Only for `private` or `unlisted`, otherwise Stacks.

**Test examples.**

- Pin three Public Stacks, try a fourth and expect the limit message. Move pins, Done, refresh and expect their order; the remaining Stacks are first-published newest first.
- Make a pin Private or Invite Only; it is unpinned and disappears from visitor profiles and counts.
- With 3 Public, 1 Invite Only and 1 Private, owner defaults to 3 Public; visitors see only those 3 and Connect.
- Search Stacks, Select all, confirm deletion: only matching IDs are removed, atomically. A failed deletion keeps all and retains selection.
- Open a draft (including edit draft) from Profile at Build; exit to Drafts with the saved content. Direct-link/refresh recovery still works.
- Block a user from ⋯ and verify bilateral hidden profiles/content.

## Flow 9: Send picks and Inbox

People send single picks to each other and see activity on their own Stacks in Inbox.

**Asks: removed (Agreed Nov 30, Profile v2 Q1).** No Ask record, AskCard, Ask sheet, Asking card, Past asks, Answer with a stack, private-answer warning, ask Activity type or answer-notification setting is part of the product. Historical references in decision logs/archived sources are retained only as superseded history.

### Send a pick

**📨 Send** on a pick opens the send sheet: "Send this pick · “Black Coffee” lands in their Inbox › Messages as a card they can open." It shows a row of people (Proposed default: people the user follows who follow back, most recently messaged first). Tapping one sends at once and toasts "Sent to Kenji 📨". **Share the whole stack instead** closes this and opens Flow 4. Sending requires sign-in. A pick from a Private Stack can't be sent (Proposed default; the Send button is hidden for non-owners anyway, because they can't see it).

### Inbox

**Who and where.** Inbox in the nav bar. Signed-out users see a sign-in prompt (Proposed default). Header **Inbox** with **Mark all read**, which clears unread state in both Activity and Messages (Agreed). Tabs: **Activity** and **Messages** (with an unread badge).

**Activity.** Filter chips All, Comments, Likes, Remixes, Saves, Reposts. Items are grouped New, Today, Earlier: avatar, "Kenji liked Mexico City Bars", the comment text for comments, and time. Unread items have a tint and a dot, and stay unread under New after Inbox is opened (only the bottom bar's badge clears). Tapping an item marks it read and opens the Stack; tapping the avatar opens that person's profile. A new follower appears as "Kenji started following you" under All; tapping it opens Kenji's profile. Following again after an unfollow doesn't notify twice (Agreed). Empty: "Nothing yet · When people like, save, remix, or comment on your stacks, you'll see it here."

**Messages.** A thread shows the other person ("Kenji Sato @kenji.eats"), text bubbles and pick cards. A pick card shows the Stack emoji, "Pick 2 · {Stack}", the pick and its note, with **Open in stack** (opens the Stack at that pick). Empty: "Send any pick from a stack with 📨 Send." If the pick or its Stack is no longer visible to the reader, the card shows "This pick isn't available" (Proposed default). Messages opens on a thread list: each row shows the person, the last message ("You: …" for your own, "📨 {pick}" for a pick), its time and an unread dot; unread threads are tinted. Tapping a row opens the thread and marks it read. The thread header shows the person (tap for their profile); the composer says "Message Renata…", sends on Enter or the send button, and the send button is disabled while empty. A thread with no messages says "Say hi, or send Renata a pick from any stack." The Inbox badge counts unread threads plus unread Activity.

**Saved.** Read state, sends and messages save at once and sync across devices. Opening a thread marks it read.

**Test examples.**

- Kenji likes a user's Stack. Expect a New Activity item, the Inbox badge +1, and after **Mark all read** both badges cleared.
- Send "Fuunji" to Kenji. Expect a pick card in Kenji's Messages; Kenji taps Open in stack and lands on Fuunji in its Stack.

## Flow 10: Sign in, sign up, log out

Sign-in appears only when someone tries an action that needs an account, and the action they tried completes right after (Agreed pattern in the mockup).

**Who and where.** Anyone signed out. Triggers are listed under Global rules, plus Sign in / Create account on the signed-out Profile tab.

**Steps.**

1. The modal "Sign in to continue" shows the action's own message, **Sign in / Create account** and **Not now**.
2. Sign in / Create account opens one screen for both sign-up and sign-in (Agreed, D-8) with two choices: **Continue with Google** and **Continue with email**. Email asks for an address, sends a 6-digit code, and the user enters it. Google uses the standard Google consent screen. The app then checks for an account with that verified email: a returning user goes straight in; a new user chooses a display name and username (same rules as Edit profile) before continuing. **One account per email (Agreed).** Google and email codes reach the same account when the email is verified. Signing in with Google using an address that already has an email-code account (or the reverse) opens that account; it never creates a second profile.
3. On success the modal closes, the user is signed in, and the pending action runs once, e.g. the like is applied.
4. On failure (wrong code, expired code, network): an inline error, and the user stays in the step. Codes expire after 10 minutes (Agreed). Proposed default: 5 wrong tries lock that code; **Resend code** is available after 30 seconds. If Google sign-in is cancelled, the user returns to the sign-in screen.
5. **Not now**, closing the modal, or leaving the page: nothing happens and nothing is saved. The pending action is dropped.

**Returning later.** Sessions persist on the device until Log out (Proposed default: 90 days). A shared link opened in a new browser is visible without signing in.

**Log out** (Settings or the profile share sheet): signs out, returns to Home, toast "Logged out". Nothing is deleted; the next sign-in restores everything, because all data is on the server.

**Test examples.**

- Signed out, tap Save on a feed card, complete sign-in. Expect the Stack saved and in Profile › Saved, with no second tap.
- Signed out, tap Like, then Not now. Expect the like count unchanged.
- Sign in on a second device. Expect the same drafts.

## Build handoff

This section is for the coding agent. It turns the flows above into layouts, tokens, components and assets, walks one Stack through its whole life, and lists every detail the design doesn't settle. Rules elsewhere in this spec win over anything here. Design files: "Stack App - Party Mode" (phone), "Create Flow Screen Party" (editor, embedded in the phone app) and "Stack Desktop - Party Mode" (desktop) in the design canvas.

### Responsive behavior: editor and published pages

Breakpoints: **phone** under 768 px, **tablet** 768–1023 px, **desktop** 1024 px and up. The editor is a full page at `/new`, `/drafts/{id}` and `/{handle}/{slug}/edit` on every size, never a dialog. Items marked **Proposed** aren't drawn in the design; build them as written unless told otherwise.

| Area | Phone | Tablet | Desktop |
| --- | --- | --- | --- |
| Editor shell | Full screen. Build has Exit, save status, Save draft and two-step progress. Its bottom bar has Finalize; Finalize has ‹ Edit and Publish in the same slot. | Centered column remains usable; v4 layout details await Q9. | Preserve a usable centered layout. The older two-column settings design is superseded; v4 details await Q9. |
| Start (title and description) | Build opens with title and optional description together; Enter moves title → description → first pick. | Same fields. | Same fields. |
| Build: items | Selected pick is a white bordered card ending below Done; unselected picks are plain rows. | Same. | Same. No trash control; pointer and keyboard reorder must work. |
| Build: format toolbar | Below the selected card: Section, Numbered, Bulleted, Link, Tags, Location and hide chevron. | Same six actions; retain keyboard reachability. | Same six actions. Use the v4 typing rules; Cmd/Ctrl+K remains the proposed link shortcut. |
| Link entry | Bottom sheet: **Link** ("Paste a link", up to 2,048), **Name** (optional, up to 40), a "Shows as" preview chip, then Remove link (when editing) and Save. A URL without a scheme gets `https://`. Enter in either field saves. | Same sheet as a centered dialog, max 480 px. | Popover anchored under the selected item, same fields and buttons, closes with Escape (Proposed). |
| Tags | Tags tray slides up above the keyboard: 5 suggested groups, "Your own" field, max 3 per item, Price picks one. | Same as dialog. | Popover anchored to the item, same content (Proposed). |
| Reordering | Long-press drag (rows slide aside, a pink line shows the landing place) with edge auto-scroll; a heading moves by itself; selected heading ↑/↓. No Edit menu, trash or Finalize › Order. | Same interactions. | Drag plus Alt+↑/↓. Hover presentation awaits Q9. |
| Finalize | Expanding feed-card preview on cream; attached Theme / Privacy / Category panels; fixed ‹ Edit and Publish. | Keep usable; visual details await Q9. | Keep usable; visual details await Q9. Do not build the older settings/live-preview split. |
| Preview | The Finalize card itself expands in place; selected theme is on its band and badge only. | Same behavior. | Same behavior; width treatment awaits Q9. |
| Publish | Black Publish beside ‹ Edit; faded for content problems and explains them on tap. Existing title/status/retry safeguards apply. | Same. | Same action and recovery rules. |
| Published screen | "Your Stack is live" with Share your Stack, Start another stack, Done. | Same, centered. | Same, centered card max 480 px. |
| Stack page, signed in | Theme band, Back pill, card with author, title, description, sections and picks (no tag filter since Dec 4); bottom action bar (Comments, Like, Save, Repost, Remix, Share). Bottom nav hidden. | Single centered column max 680 px; action bar sticks to the bottom of the column. | Banner across the top, Stack card max 680 px overlapping it, 300 px sticky right sidebar (Share, Remix, counts, author card, More from). Left rail visible. |
| Link page, signed out (D-4) | Theme band, avatar, name · handle, emoji + title, description, tag chips, picks as link cards with ↗, "made with stack." (its bucket-list call to action was removed with buckets, Nov 30; a new one needs design) | Same, centered, max 600 px. | Same centered column max 600 px over a full-width theme band; a small "Sign in" button top right (Proposed). |
| Unavailable page | "This stack isn't available" with a link to Explore. | Same. | Same, centered. |
| Editing after publication | Same Build → Finalize → Publish; editing status in the header and Published after success. | Same. | Same. |

### Shared styles (design tokens)

Define these once (CSS custom properties or a theme file) and never hard-code them in components. Colors are OKLCH, exactly as in the design.

| Token | Value | Used for |
| --- | --- | --- |
| `ink` | `oklch(22% 0.04 300)` | Borders, hard shadows, primary dark buttons, body text on light |
| `ink-strong` | `oklch(15% 0.05 300)` | Big titles |
| `cream` | `oklch(98% 0.02 95)` (about #FCF9EA; agreed Dec 3) | App background on every screen and the browser bar, text on dark buttons |
| `paper` | `oklch(99.5% 0.01 95)` (about #FFFEF6; agreed Dec 3) | Inside Stacks: feed cards, profile and Explore tiles, the Stack page, the editor's picks |
| `white` | `oklch(100% 0 0)` | Menus, search boxes and sheets' inner cards |
| `surface-muted` | `oklch(94.5% 0.025 95)` | Settings groups, grouped rows, info notes |
| `text-muted` | `oklch(42% 0.035 300)` to `oklch(47% 0.035 300)` | Subheadings, meta, handles |
| `divider` | `oklch(92% 0.02 95)` | 1 px row dividers |
| `pink` | `oklch(55% 0.22 350)` | Follow, accents, focus ring, unread dots, the period in "stack." |
| `pink-hot` | `oklch(66% 0.24 350)` | Highlight tag chips (Must-do, Hidden gem) |
| `yellow` | `oklch(92% 0.17 100)` | Create, Remix, active nav, call-to-action cards |
| `link` / `link-bg` | `oklch(42% 0.17 255)` / `oklch(95.5% 0.025 255)` | Link chips |
| `danger` / `danger-text` / `danger-bg` | `oklch(52% 0.2 25)` / `oklch(45% 0.2 25)` / `oklch(97% 0.03 25)` | Delete buttons, errors, "Not saved · Retry" |
| `success` / `progress` | `oklch(90% 0.1 150)` / `oklch(75% 0.2 145)` | Done chips, progress bars |
| Theme colors (6) | `oklch(86% 0.13 85)`, `oklch(84% 0.12 40)`, `oklch(84% 0.09 260)`, `oklch(85% 0.1 160)`, `oklch(85% 0.1 340)`, `oklch(88% 0.12 110)` | Stack bands, card headers, link preview image |
| Tag group colors (bg / text) | Highlight `oklch(66% 0.24 350)` / white; Price `oklch(92% 0.08 150)` / `oklch(30% 0.1 150)`; Good for `oklch(92% 0.06 240)` / `oklch(32% 0.12 250)`; Know before `oklch(93% 0.09 90)` / `oklch(34% 0.08 70)`; When `oklch(92% 0.06 300)` / `oklch(34% 0.12 300)`; custom tags `oklch(94% 0.02 95)` / ink | Pick tag chips and filter chips |
| Category colors (12) | As in the Explore tiles (Food & Drink `oklch(84% 0.12 40)`, Travel & Places `oklch(85% 0.1 160)`, Art & Design `oklch(85% 0.1 340)`, Technology `oklch(88% 0.12 110)`, Learning `oklch(84% 0.09 260)`, Home & Living `oklch(86% 0.13 85)`, Style & Shopping `oklch(87% 0.08 20)`, Entertainment & Culture `oklch(85% 0.1 300)`, Health & Wellness `oklch(88% 0.09 150)`, Business & Money `oklch(87% 0.06 230)`, Sports & Outdoors `oklch(86% 0.1 130)`, Games & Hobbies `oklch(88% 0.1 60)`) | Explore category tiles and chips |

- **Type.** Headings: Outfit 800–900, tight letter-spacing (about −0.02em; titles −0.03em). Body and UI: Inter 400–800. Numbers, URLs and code: IBM Plex Mono 400–600. Sizes: Stack title 26–30 px on phone, 44 px desktop; section heading 18–22 px; pick heading 15 px phone / 17 px desktop at weight 600; subheading 14 / 15 px regular in `text-muted`; meta 12–13 px; small caps labels 10.5–11 px, weight 700–800, uppercase, letter-spacing 0.07em.
- **Borders.** 2 px `ink` for cards, buttons, inputs, sheets' top edge; 1.5 px for chips; 1 px `divider` between rows.
- **Shadows.** Hard offset, no blur: 2 px for small round buttons, 3 px for buttons and inputs, 4–6 px for cards (`Xpx Xpx 0 ink`). Primary dark buttons use a pink offset (`3px 3px 0 pink`).
- **Radius.** Pills and buttons 999 px; cards 22–26 px; sheets 28 px top corners; inputs and grouped lists 14 px; small tiles 10–16 px.
- **Spacing.** 4 px base. Screen padding 16–20 px on phone, 40 px on desktop. Tap targets at least 44 × 44 px.
- **Motion.** Sheets slide up 280 ms `cubic-bezier(.2,.8,.2,1)`; bottom nav slide 180 ms; skeleton shimmer 1.2 s; emoji wallpaper drift 18 s linear loop; desktop card hover lifts 1 px with a deeper shadow. All motion off with Reduce Motion.
- **Light theme only in v1.** No dark mode (Proposed).

### Reusable components

Build these once; screens are compositions of them. States listed must all exist.

- **AppShell:** bottom nav (phone; five items, Inbox badge, fixed while scrolling) or left rail (tablet icons, desktop full). Hidden in the editor and on Stack detail on phones.
- **TopBar:** Back pill ("‹ Back", 2 px border, 3 px shadow), centered title, optional right action.
- **Button:** variants primary-dark (ink, cream text, pink shadow), yellow, outline (paper + ink border), pink (Follow), danger, text-only, icon-round (28, 34, 40 px). States: default, hover (desktop), pressed, focus-visible, disabled (with reason text below), loading.
- **Chip:** tag chip (group colors, 1.5 px border), filter chip (selected gets 2 px shadow), count badge, "N picks" badge.
- **SegmentedControl / Tabs:** pill track with ink selected segment; `role=tablist`.
- **Switch, RadioCard** (visibility options with one-line descriptions), **TextField** (with counter at 80% of limit, red "N over" past it), **TextArea** (no line breaks).
- **Sheet → Dialog:** bottom sheet on phone, centered dialog max 480 px on tablet and desktop; focus trap, Escape closes, focus returns.
- **Toast:** dark pill above the nav, 1.8 s (undo toasts 5 s), `role=status`.
- **EmojiWallpaper:** repeated emoji at 18–20% opacity, slow drift, decorative (hidden from screen readers).
- **StackBand / StackHeader:** theme color + wallpaper + "N picks" badge + date.
- **StackCard** (feed: band, author row, title, description, first 3 picks, "See all N picks", action row), **StackTile** (profile and Explore grids), **StackRowMini** (lists).
- **PickRow:** number or bullet, heading (600), subheading, LinkChip, tag chips, owner/visitor actions (Send; 28 px visual inside a 44 px target). Variants: detail, link page (whole row is a link card with ↗), editor (selected, reorder, delete).
- **SectionHeading:** 4 px ink bar + Outfit 800 label + 2 px rule.
- **LinkChip:** link icon + custom name or domain.
- **Avatar:** photo or initials; sizes 16–112 px.
- **CommentRow** (with inline delete confirm), **NotificationRow**, **ProgressBar**, **Skeleton** (card and detail shapes), **EmptyState**, **InlineErrorBox** ("Fix N things before publishing"), **SaveStatusPill** (Saving… / Saved just now / Not saved · Retry / No changes yet / Unsaved changes).
- **Editor parts:** reuse the existing editor, toolbar, tags, links, draft and publish helpers where they fit. The v4 surfaces are a Location sheet, drag reorder, section arrows, a feed-card preview and attached Theme/Privacy/Category panels. These describe responsibilities, not a requirement to create a component for every name.
- **Pages built from these:** LinkPage, UnavailablePage, Published screen, and the link preview image renderer.

### Assets the coding agent needs

- **Fonts:** Inter (400, 500, 600, 700, 800), Outfit (600, 700, 800, 900), IBM Plex Mono (400, 500, 600) from Google Fonts. Self-host them in production with `font-display: swap`.
- **Icons:** simple line icons on a 24 px grid, stroke 2–2.6, round caps and joins, drawn as inline SVG in the design: back chevron, forward chevron, chevron down, search, home, plus, profile, inbox, heart (outline and filled), bookmark, repost, comment, share arrow, link, send, trash, flag, more (⋯), check, close (×), up and down arrows, drag handle, globe, lock, camera. Use one icon set (Lucide matches closely) instead of copying the SVGs one by one.
- **Emoji:** system emoji in the app (wallpapers, themes, tags, statuses, categories). The 12 theme emoji: 🍸 🍜 ☕ 📖 ✈️ 🛍️ 🖥️ 🎧 🌮 🌴 🎨 ✨.
- **Wordmark:** the text "stack" in Outfit 900 with a pink period. It is not an image.
- **Link preview image:** generated per Stack at 1200 × 630 from the StackBand layout (see Flow 3); the emoji there must be drawn with an emoji image set because servers have no system emoji (see the flags below).
- **No bitmap images** besides users' profile photos (400 × 400 crop) and generated link previews.
- **App icons:** the [Stack icon pack](../project/party-mode/icons/README.md) supplies the favicon, app icon, Apple touch icon and web app manifest icons. The signed-out marketing page is still covered by G-14.

### Worked example: one Stack from draft to edit

The example data is made up for testing; use it as seed data and in end-to-end tests. Renata Díaz (`@renata.diaz`, signed in with Google) makes a Stack on her phone, finishes it on her laptop, shares it, and edits it a week later.

**1. Start on the phone.** Renata taps + and Build opens with the caret in the title. She types "Late-Night Tacos in CDMX", Enter, the description, Enter, then writes the first pick. A single draft is autosaved from the first character and keeps its URL and latest saved content.

**2. Build on the phone.** In the first empty numbered item she types the heading "El Vilsito", then the subheading "Mechanic shop by day, al pastor stand by night". Tags › Late night, Price › `$`, Know before › Cash only (3 of 3; the rest dim). Enter from the last pick's subheading adds item 2: "Taquería Orinoco" / "Get the trompo. Open till 3am". Link › pastes `orinoco.com.mx`, Name left empty; the sheet shows "Shows as: orinoco.com.mx" and saves it as `https://orinoco.com.mx`. Toolbar › Section adds "Centro" above a new item 3: "Los Cocuyos" / "Suadero since 1953, tiny counter" with Hidden gem and `$`. She then taps the + above item 1 and adds a section "Roma & Condesa" so the first two items have a heading too. She sets Location to "Mexico City" and sees its chip below the description. Every change autosaves; each item gets a permanent id (`p_1`, `p_2`, `p_3`) the moment it's created.

**3. Reorder on the phone.** She holds Taquería Orinoco and drags it above El Vilsito. Numbers renumber across sections and item IDs remain stable.

**4. Finish on the laptop.** She reopens the draft at Build, edits the second pick's subheading and clicks Finalize. Keep the flow usable at desktop widths; the new wide layout awaits Q9.

**5. Finalize and preview.** The card band shows 🌮 on `oklch(84% 0.12 40)` while the page stays cream. She keeps Public and selects Food & Drink and Travel & Places in the Category panel. See all expands the same card.

**6. A content-rule miss.** A description of 172 characters shows a red counter on Build. Publish is faded; tapping explains "Description is 12 over 160 characters." She uses ‹ Edit to trim it and returns to Finalize.

**7. Publish.** `POST /stacks` from the draft returns Stack `s_4hq9` with slug `late-night-tacos-in-cdmx`. The draft `d_8f2k` is deleted. The Published screen shows "Your Stack is live". Live URL: `stack.app/renata.diaz/late-night-tacos-in-cdmx`. It appears at once on her profile, in followers' Following feeds, in For you, Explore (Food & Drink, Travel & Places) and search (title, city, handle, categories).

**8. Share.** Share your Stack › Link page › Copy. Pasted into a group chat, the link unfurls with the preview image: 🌮 on the orange band, "3 picks", "Late-Night Tacos in CDMX", @renata.diaz, the stack. wordmark. The link title reads "🌮 Late-Night Tacos in CDMX" and the description is her description. No pick names appear in the preview.

**9. A visitor opens the link (signed out, phone).** Jordan taps the link in the chat. They get the **link page** (D-4): band, Renata's avatar and name, title, description, tag chips (All 3, Hidden gem, $, Cash only, Late night), and picks as cards. Tapping the Hidden gem chip leaves only Los Cocuyos ("1 of 3 picks"). Tapping Taquería Orinoco's ↗ opens `https://orinoco.com.mx` in a new tab (`rel="nofollow noopener noreferrer ugc"`).

**10. A signed-in visitor (desktop).** Kenji opens the same URL on his laptop and gets the **Stack page** layout: banner, Stack card, and a right sidebar with Share, Remix, counts, the author card and More from Renata.

**11. Edit after publication (one week later, phone).** Renata opens the Stack from her profile and taps Edit stack. The editor opens at Build with the status "No changes yet". She adds "Tacos Los Alexis" / "Best suadero north of Centro" to Centro and drags El Vilsito to the top. She changes the title to "Late-Night Tacos in Mexico City". The status reads "Unsaved changes".

- The live Stack is replaced. The URL **does not change**: `.../late-night-tacos-in-cdmx` stays (the slug is fixed at first publish, D-1). She taps Finalize and Publish, then sees Published. The Stack keeps its position in feeds and on her profile.
- The link preview image is regenerated with the new title, and its URL carries the new version so chat apps fetch it fresh.
- If she had also edited the Stack on her laptop in between, Publish would first show "This stack changed on another device" with Replace with my version / Cancel and keep editing.

### Details the agent would otherwise guess

Each has a default so the build isn't blocked. **Decision needed** means it needs your call before launch; **Proposed** means build it as written unless you change it.

| # | Detail | Default | Status |
| --- | --- | --- | --- |
| G-1 | Desktop and tablet editor layout (two columns, live preview, popovers, drag handles) isn't drawn. | As in the responsive table above. | Proposed |
| G-2 | Link chips: the prototype shows the custom Name or the domain; Flow 1 says the line shows the fetched page title and site icon. | Show the custom Name if given, else the domain (as the prototype). Fetch the page title only as a suggested Name in the link sheet. | Decision needed |
| G-3 | Numbered and bulleted items in the same Stack. | Allowed. Numbers count only numbered items and run continuously across sections (01, 02 in one section, then 03). | Proposed |
| G-4 | Emoji look different on iPhone, Android and Windows, and servers can't draw system emoji for the link preview. | System emoji in the app; the preview image uses the open Twemoji set. | Decision needed |
| G-5 | Favicon, app icon, Apple touch icon and manifest icons. | Use the supplied yellow "s." files and manifest guidance in the [Stack icon pack](../project/party-mode/icons/README.md). | Supplied |
| G-6 | Slug for titles that are all emoji or non-Latin script. | Remove accents, keep a–z and 0–9; if nothing is left, use `stack`, then `-2`, `-3`. | Proposed |
| G-7 | Signed-out link page on desktop isn't drawn. | Centered column max 600 px on a full-width theme band, small Sign in button top right. | Proposed |
| G-8 | Pressed state on touch screens. | Buttons move 1 px down-right and their hard shadow shrinks by 1 px while pressed. | Proposed |
| G-9 | Where the old "theme" presets (Default, Cream, Ink, Sage) in the editor code fit. | Not used. A Stack's look is its emoji + one of the 6 theme colors. | Proposed |
| G-10 | Dates. | "Published Nov 22" in the viewer's locale and time zone; relative times (2d, 3h) in feeds and Activity. | Proposed |
| G-11 | Category tags and Explore before there's content. | Categories with no Public Stacks show "Nothing here yet · Be the first to add one" and stay in the grid. | Proposed |
| G-12 | Images inside picks. | None in v1; a pick is text, tags and one link. | Proposed |
| G-13 | Long words and URLs in headings. | Wrap anywhere (`overflow-wrap: anywhere`) rather than overflow. | Proposed |
| G-14 | Signed-out marketing home page at `stack.app`. | Signed-out visitors see Home's For you feed with a sign-in banner; no separate marketing page in v1. | Decision needed |

## Conflicts between the mockups and agreed rules

Ten places where the current mockup contradicted an agreed decision or a rule above. All are resolved; build the resolution, not the mockup.

| ID | What the mockup does | What it conflicts with | Proposed resolution |
| --- | --- | --- | --- |
| C-1 | Sends and pick messages store the pick's position ("stack:index"). | Agreed: owners can edit Stacks after publishing, and a sent pick must track the same pick. Reordering or deleting a pick moves every later reference to the wrong pick. | Decided: every pick gets a permanent id, and sends and messages point at that id. (Pins and check-offs were removed with buckets, Nov 30.) |
| C-2 | The editor header says "Saving…" and "Saved just now", but nothing is stored until Save draft or Close; a refresh loses the work. | The status promises a save. | Decided: real autosave to a server draft (Flow 1). |
| C-3 | Settings says "Allow others to fork", Activity has a Forks filter, the signed-out profile says "track your forks". | Agreed term is remix ("remix gets a fresh theme"). | Decided: say remix everywhere ("Allow others to remix your stacks", "Remixes", "track your remixes"). |
| C-4 | Remix logic exists but no button reaches it. | Agreed: remix is in, with a freshly suggested theme. | **Decided: add a Remix button to the Stack detail bottom bar, next to Repost, for non-owners when the owner allows remixing (Flow 8). Remix is in v1.** |
| C-5 | The Following feed includes followed users' Unlisted and Private Stacks. Explore's Recently added, category samples and featured category include non-public Stacks. Another user's Reposts tab can list Stacks the viewer can't open. | Agreed visibility: Unlisted and Private never appear in feeds or discovery. | Decided: every feed, Explore section, search result and profile list shows only Public Stacks, and never lists a Stack the viewer can't open. |
| C-6 | "Answer with a stack" marks the ask "Answered ✓" as soon as it's tapped. | An unpublished draft isn't an answer. | Decided: mark answered only on publish, and notify the asker then (Flow 9). Superseded Nov 30: Asks removed from Stack (Profile v2 Q1). |
| C-7 | The original's remix count goes up when the remix editor opens. | Counts should reflect real remixes. | Decided: count the remix and notify the owner only on publish. |
| C-8 | The private profile shows a fixed 128 followers; the public view shows 142. | Agreed: public view must look like what visitors see. | Decided: show the real count in both. If the owner hides counts, visitors don't see them; the owner always does. |
| C-9 | Hidden leftovers: an old public-profile screen ("Previewing your public profile · Done"), the old create editor, a "Contact button" sheet that duplicates Edit links, the Wrapped overlay and banner. | Agreed: public view uses the other-user layout; Wrapped is off; the new create flow replaces the old. | Decided: remove the old public-profile screen, old create editor and Contact button sheet; nothing reaches them. The public profile reuses the other-user layout; the owner's Public view toggle was later removed (Agreed). Keep Wrapped behind a flag that stays off. |
| C-10 | Create offers categories Food & Drink, Books, Travel, Home, Shopping, Tech; Explore shows Food & Drink, Travel, Books, Home, Art & Design, Tech. | One taxonomy is needed for search and Explore to work. | Decided: one list of 12 platform categories, used in Create, Explore and search (see Core concepts). |

## Decisions for me

All ten are decided (latest answers below); every flow above is written to match.

| ID | Question | Options | Recommendation |
| --- | --- | --- | --- |
| D-1 | What happens to a shared link when the owner renames the Stack or changes their username? (Flows 2, 3, 8) | A) Keep the designed URL `/{handle}/{slug}`, store every past handle and slug, and redirect old links forever. B) Freeze the slug at first publish. C) Let old links break. | Decided: B for titles (slug fixed at first publish), A for usernames (old ones redirect and stay reserved to the account). Permanent internal id underneath. Editable slugs later, not v1. |
| D-2 | When a Stack goes Private, what happens to other people's saves and reposts? (Flow 2) | A) Hide them everywhere; they come back if it's made Public or Unlisted again. B) Keep showing a copy to people who already saved it. C) Delete them for good. | **A.** Decided: hide, don't delete. Saves and reposts disappear and come back if the Stack is made Public or Unlisted again. (Pins were removed with buckets, Nov 30.) |
| D-3 | What happens to someone's bucket item when the pick or its Stack is deleted? | — | **Decided Dec 4 (buckets are back):** the item stays, from its copy, marked "No longer in this Stack" (pick removed) or "Stack no longer available" (Stack deleted or not visible). |
| D-4 | Which layout does a shared link show? (Flow 3) | A) Link page for signed-out visitors, app detail for signed-in users. B) Always the link page. C) Always the app detail. | **A.** Decided: signed-out visitors get the link page; signed-in users get the app view. Same URL. |
| D-5 | What does "Private account" in Settings do? (Flow 8) | A) Remove it from v1; per-Stack visibility covers privacy. B) Build follow requests: only approved followers see Public Stacks. | **A.** Decided: no private profiles in v1; remove the switch from Settings. Privacy is per Stack (see Core concepts). |
| D-6 | How does "Next time I'm in {city}" work? (Flow 6, removed Nov 30) | A) No location tracking in v1: the pin is grouped under Trips with no automatic reminder. B) Ask for browser location and check it when the app opens. C) Drop the option. | Decided: C. Remove the option; no location use in v1. |
| D-7 | Are buckets private or public? | — | **Decided Dec 4:** each bucket chooses Public, Invite Only or Private; Private by default; Unsorted is always Private. |
| D-8 | How do people create accounts and sign in? (Flow 10) | A) Email one-time code. B) Email and password (Settings mentions it). C) Google or Apple sign-in. | Decided: Continue with Google and Continue with email (6-digit code) on one screen; one account per verified email (Flow 10). |
| D-9 | Who can post an ask, and who sees it? (Flow 9) | A) Any user can post an ask; asks last 1 or 3 days; a simple post sheet gets designed. B) Leave asks out of v1. | **A.** Decided: A, with asks on the asker's profile instead of Home, to drive profile visits (Flow 9). Superseded Nov 30: Asks removed from Stack (Profile v2 Q1). |
| D-10 | Is Like in v1? (Flow 5) Remix is decided: yes (C-4). | A) Yes, as in the current design. B) No; an earlier MVP plan removed likes. | **A.** Decided: keep Likes in v1; they rank Trending in Explore. |

## Screen-by-screen coverage

Every screen, sheet and menu in the current mockups, the flow that defines it, and any action still without a defined outcome. "None" means every visible action is covered.

| Screen, sheet or menu | Defined in | Actions with no defined outcome, or open items |
| --- | --- | --- |
| Bottom nav bar | Global rules | None |
| Home: header, ✅ done chip, Bucket list row | Flows 5, 6 and 7 | None (the ✅ done chip replaces the XP level chip and toggles the done history, Dec 4). |
| Home: feed (For you, Following) and feed card | Flow 5 | Comment delete: designed (trash button, inline confirm, 5-second Undo). |
| Explore and search results | Flow 5 | None |
| Stack detail: header, ⋯ menu (non-owners), pick rows (no tag filter since Dec 4) with a small send button, bottom bar with Remix | Flow 3 | None |
| Comments panel, with a report flag on others' comments | Flows 3, 8 | None |
| Stack settings sheet (visibility, Edit, Delete) | Flow 2 | None |
| Share sheet: Reels / TikTok | Flow 4 | The mockup's TikTok, Reels and Save video only show toasts; real export behaviour is a Proposed default. |
| Share sheet: Link page (Copy, Open page) | Flow 4 | None |
| Link page in the browser (live and Unlisted) | Flow 3 | The "Prototype: Live page / Private or deleted" switch is a mockup control and must not ship. |
| "This stack isn't available" page | Flow 3 | None |
| Repost sheet | Flow 5 | None |
| Remix sheet | Flow 8 | None |
| Send sheet | Flow 9 | Who appears as a recipient (Proposed default: mutual follows). |
| Own profile (⋯ menu, Stacks ▾, Saved, Reposts, Drafts ▾, Connect, hold/Select/confirm) | Flow 8; Profile v2 | Built (P1–P10); see profile-v2-plan.md |
| Public profile (Public Stacks, Connect) | Flow 8 | Built (P9) |
| Another user's profile (⋯, Follow, Stacks, Connect) | Flow 8 | Built (P9, Dec 3 view) |
| Private-answer warning sheet | Flow 9 | None |
| Connect tab | Flow 8 | Built (P2/P3, P9) |
| Profile menu ⋯ and separate share card (owner settings/logout; visitor Share/Block; Report later) | Flow 8 | Built (P1, P9); Report is its own step |
| Block confirm | Flow 8 | None |
| Report menu and Report sheet (form, sent, already reported) | Flow 8 | Not built yet (its own step); review and moderation tools are out of scope for v1. |
| Edit profile, photo menu, Move and scale | Flow 8 | None |
| Edit links | Flow 8 | None |
| Settings and privacy | Flow 8 | Help center and Terms and privacy: designed (in-app screens; placeholder legal wording). |
| Account and sign-in | Flows 8, 10 | None |
| Blocked accounts | Flow 8 | None |
| Inbox: Activity | Flow 9 | None |
| Inbox: Messages thread list, thread with composer | Flow 9 | None |
| Sign-in sheet (start, email, code, profile setup) | Flow 10 | None |
| Create: Start (title and description on Build) | Flow 1 | None |
| Create: Build editor (selected card, toolbar, Location, tags, links, drag, section arrows, typing keys) | Flow 1 | Q3, Q5, Q7–Q9 as applicable |
| Create: Finalize (expanding feed-card preview, settings panels, ‹ Edit and Publish) | Flow 1 | Q10 preview cutoff; Q9 responsive details |
| Create: title sheet | Flow 1 | None |
| Create: Published screen | Flow 1 | None |
| Edit mode: Build → Finalize → Publish | Flow 2 | Existing conflict/recovery protections required |
| Removed: Home Ask the group, all Asks, Manage stacks screen, Feature sheet, Contact button sheet, old public-profile screen, old create editor, standalone Drafts step, Private account switch, Bold and Paragraph tools | C-9, D-5, D-9, Content rules | Not to be built. Wrapped stays built but switched off. |

**Required screens and states the design still doesn't show.** Everything listed as missing in the first draft has now been designed (sign-in, Remix, link and unavailable pages, Messages, photo picker, reporting, content-rule validation). What remains:

- Review tools behind reports (Agreed for v1: simplest option). Every report is sent to a shared support inbox and logged in a spreadsheet (reporter, item, reason, details, time). The team reviews by hand and removes content or suspends accounts directly in the database. No admin screen and no auto-hiding in v1; a light admin page (list of reports with Dismiss, Remove content and Suspend, plus hiding an item after 3 reports) is the planned next step.
- Done: every sample Stack now uses heading + subheading items ("Name — note" lines were split into the two fields). Older "Name — note" lines, in saved data or when opened in the editor, are converted the same way and never become paragraphs. Item headings show semi-bold everywhere (Stack page, editor, previews), with subheadings regular and gray.
