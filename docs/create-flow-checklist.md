# Create flow checklist (spec, Flow 1 and the editor rows of "Responsive behavior")

Every detail of creating and publishing a Stack, and where it's built. Tick items off as they ship. Agreed Nov 26: phone first (2d); tablet and desktop in a later task.

## Built

- **Drafts (2a):**
  - autosave about a second after each change;
  - the draft's own address, `/drafts/<id>`, and a refresh reopens it at its step;
  - the leave warning while a save is pending;
  - Exit: no draft when empty, otherwise "Draft saved" and Profile › Drafts.
- **Picks (2b):**
  - heading (80), subheading (100), up to 2 links, up to 3 tags;
  - the tags tray: 5 groups, "Your own", one price, and the 3-tag message;
  - the link sheet: Link, Name, "Shows as", Remove link, https:// added;
  - full web addresses written into a pick become links;
  - Edit › Reorder / Delete, with a 5-second Undo.
- **Counters (2b):**
  - shown at 80% of a limit, red past it with "N over", and text is never cut: title, description, pick heading, subheading, section title, tag, city (2c);
  - "15 of 15 items · remove one to add another";
  - "A Stack can have up to 5 sections.";
  - line breaks become spaces.
- **Save status on every step (2b).**
- **Finalize and Preview (2c), as in the design:**
  - theme card, Privacy, place question and city, categories, Order;
  - the full-screen Preview;
  - the dark Publish.

## 2d: the phone create flow matches the design, plus missing details (PR #44)

- [x] ~~Title, Description and Build match the design: top bar, status pill, progress bar, fields, pick rows, toolbar, tags tray, link sheet, bottom bar. Pink accent, ink text and the design's fonts.~~ Superseded by the Nov 29 v4 target; historical shipped check.
- [x] The tags tray opens as a panel under the toolbar, with group hints ("Price · pick one") and a "2/3" count. Tapping "Your own" or its field puts the cursor there.
- [x] No warning box above the picks: each pick says what to fix under it ("Needs a heading.", "heading 92/80 · 12 over", an older web address). A section with picks and no title says "Needs a title."
- [x] Placeholders as in the design: "Item (required)" (the design says "Item name", but the word "name" makes iPhones offer contacts; agreed Nov 26), "Add a short reason or useful context (optional)". Autofill is off in every create-flow field.
- [x] Save failure reads **"Not saved · Retry"**, with Retry (Flow 1, What is saved and when).
- [x] The Build header shows the item count ("5 items · 2 links") (Flow 1, step 3).
- [x] **Shift+Enter does nothing** in pick fields, so no line breaks (Responsive behavior, Build: format toolbar).
- [x] Publish is black with a pink offset shadow (Responsive behavior, Publish).
- [x] "Your Stack is live" offers **Share your Stack, Start another stack, Done**. Done goes to Profile › Stacks, with the new Stack at the top (Flow 1, Published screen).
- [x] The save status and messages are announced politely to screen readers (Global rules, accessibility).
- [x] ~~Editing a published Stack: the buttons read **Save** and **Save and share update**.~~ Superseded by the Nov 29 v4 target; historical shipped check.
- **Checked on production (Nov 26, phone):** in a draft, Tags › Your own put the cursor in its field; the typed tag "Rooftop" saved, and after a refresh the pick still had the tag and its heading ("bar tag 1") was unchanged. Passed.
- **Deferred:** the **"+" format menu** by the current pick: Section, Numbered, Bulleted (Flow 1, step 3). The design doesn't have it, and the toolbar already offers the same three. Listed under Later tasks.

## After 2d: the theme on the Stack page (agreed Nov 26)

- [x] The Stack page shows its theme as in the design: the theme colour with the emoji wallpaper behind the page, Back (or Edit for your own Stack) as white pills, and the card's band with the emoji wallpaper and the "🌮 N picks" pill.
- [x] Changed from the design (agreed Nov 26): the band holds only "🌮 N picks", on the right. The city and date sit in a small row after the last pick: "📍 Mexico City · Published Nov 24" ("Updated Nov 26" once edited; just the date when the Stack isn't about a place). They stay stored for search and sorting.
- [x] The rest of the Stack page matches the design: the tag filter ("All N" and each tag; "Showing N of M · tag"), flat tag labels in their group's colours ("Renata says"), round Pin and Send buttons on each pick, the bottom bar's colours and yellow **Remix** with its count, a solid pink Follow, the green "Updated" box and the comments panel.
- [x] ⋯ replaces Edit (agreed Nov 26): on your own Stack it opens Edit stack, who can see it, and Delete.
- Pin, Send, Remix, and Report / Block (⋯ on someone else's Stack) show "coming soon" until those features are built (agreed Nov 26).
- [x] ~~Finalize › Preview shows the same layout, so it matches the published page.~~ Superseded by the Nov 29 v4 target; historical shipped check.
- Stacks published before the theme existed show the theme suggested from their title.
- Feed cards keep their current band for now (see "Showing the Finalize choices in feeds" below).

## Task 3: publish checks

Agreed Nov 27: to publish, a Stack needs only a title, at least 1 pick, and nothing over a limit. The theme always has one selected; the categories and the city are optional.

- [x] ~~The red "Fix N things before publishing" box on Finalize, listing each problem ("Fix this before publishing:" for one).~~ Superseded by the Nov 29 v4 target; historical shipped check.
- [x] ~~Publish looks off, with the reason under it, while a check fails ("Fix 3 things on this page to publish."). Tapping it anyway publishes nothing and shows the first problem in a toast.~~ Superseded by the Nov 29 v4 target; historical shipped check.
- [x] The city and the categories are optional (Nov 27): "City (optional), e.g. Mexico City", "Looks like a place stack. Adding the city helps people find it.", and "Optional. Pick up to 2 to help people find your Stack in Explore and search." (Task 3 first required them.)
- [x] ~~A place Stack's city: "City is 5 over 80 characters." is in the list.~~ Superseded by the Nov 29 v4 target; historical shipped check.
- [x] A section with no items: "“Roma Norte” has no items. Add one or remove the section."
- [x] On failure (agreed Nov 26): a sheet with **Try again** and **Keep editing**. Everything is kept.
  - If the draft couldn't be saved, nothing was published: "Your latest changes couldn't be saved, so nothing was published. They're still here. Check your connection and try again." The save status says "Not saved · Retry".
  - If the publish was sent but no answer came, the app first asks the server whether it went through. The server waits for a publish of that draft that's still running to finish, and refuses one that arrives after it answered "still a draft", so the answer holds:
    - live: it opens the published Stack ("Your Stack is live");
    - still a draft: editing goes on, with the toast "Couldn't publish. Your stack is still a draft. Check your connection and try again.";
    - the look fails too: "Publish status unknown", with only **Check again** (editing stays closed until it knows). A failed Check again says "Still couldn't check. Try again in a moment."
- [x] A title typed in "Name your Stack to publish" is saved to the draft at once, so it's kept if the publish fails and after a refresh.
- [x] The slug at first publish (agreed Nov 26): saved from the title and never changed; Stacks published earlier got theirs too. Since Nov 27 it's in the Stack's address (see "Readable links" below).
- The server refuses the same things: no title, a city over 80 characters, no items, a titled section with no items. The older save path (from app versions before drafts) still saves drafts, and publishing through it gets the same checks. Every published Stack gets a slug, whichever way it was published.

## After Task 3 (agreed Nov 27)

- [x] The row after the last pick shows the categories too: "📍 Mexico City · Published Nov 24 · Food & Drink" ("Food & Drink, Travel & Places" with two; nothing added with none).
- [x] ~~Editing a published Stack follows the same steps as creating: the picks, then **Finalize** (theme, "Is this about a place?" and the city, categories, Order, Preview), with Back, **Save** and **Save and share update**. It starts from the Stack's choices. Who can see it stays in the ⋯ menu.~~ Superseded by the Nov 29 v4 target; historical shipped check.
- [x] Changing only the theme, place, city or categories doesn't mark the Stack "Updated"; Updated remains limited to title, description and pick changes.
- [x] Manage stacks shows "Updated …" on the same rule as the Stack page: any edit to the title, description or picks after publishing, even seconds later (it used to ignore edits within a minute).
  - **Checked on production (Nov 27, iPhone, after PR #52):** a freshly published Stack showed no "Updated" in Manage stacks. After an edit saved through Finalize › Save & exit (89 seconds after publishing), its row ended with "· Updated" and the date. The under-a-minute case is covered by the pick editor test 8c (an edit 3 seconds after publishing).
- [x] Unsaved edits kept from before this (Nov 26) reopen with their pick edits and the published Stack's theme, place answer, city and categories. Edits saved since keep the person's own Finalize choices, including clearing the categories.
- [x] ~~Editing's buttons are **Save & exit** and **Save & share** (agreed Nov 27). After saving you go back to where you opened the editor from, past the Stack's own page if that's where you tapped Edit (so Profile › Stack › Edit › Save & exit lands on the profile); with nowhere to go back to, the profile. Back and Save & exit go by the browser's own history list, so repeated edit trips, browser Back and Forward, and an editor opened directly all land in the right place.~~ Superseded by the Nov 29 v4 target; historical shipped check.
- [x] On a narrow iPhone the Stack page and Finalize › Preview fit at default zoom: a long name or handle shortens with "…" so Follow stays in the card.
- [x] No tap-to-zoom on iPhone and iPad (agreed Nov 27, instead of 16px text boxes): Safari zoomed in when a text box under 16px was tapped (the editor's are 13–15px) and kept the zoom on every later screen, so the Stack page ran off the screen. On iPhone and iPad the page now tells Safari not to auto-zoom (maximum-scale=1); pinch-to-zoom still works there. Android is unchanged, since it would block pinch-zoom.
- **Checked on production (Nov 27, iPhone 15 Pro, Safari), after PR #50:** all passed.
  - Tapping into a pick's name in the editor didn't zoom the page.
  - Save & exit went back to Profile when the edit started from Profile, and to the Feed when it started from the Feed.
  - The Stack page fit without pinching: both edges, ⋯ and the bottom bar showed.
  - Pinch-to-zoom still worked.
  - Two trips in a row, Profile › Stack › ⋯ › Edit stack › Finalize › Save & exit, both landed on Profile.
  - After those trips (Feed › Profile › Edit › Save & exit), Safari's Back went from Profile to the Feed, not back into the editor or the Stack.

## Readable links (agreed Nov 27)

- [x] A Stack's address is `/{username}/{slug}`, like `/stackapp/cities-to-travel-to`, and a profile's is `/{username}`, like `/stackapp`. Your own `/{username}` opens your Profile tab.
- [x] The older `/s/{id}` and `/u/{username}` addresses forward to them (keeping `?comment=1`), so links already shared keep working.
- [x] The links people tap or share use them: Stack cards, Share and Copy link, the address after publishing, profile links, @mentions, follow notifications.
- [x] After a username change, links with the old username forward to the new one. The old username stays reserved to its owner (nobody else can take it), and switching back to it works (D-1).
- [x] Usernames can't be the app's file names (`favicon.ico` and the like).
- [x] A Stack's page fills the screen at its readable address too (no tab bar), however it's opened.
- [x] Safe when two requests overlap: while someone is giving up a username, nobody else can take it (the second request waits, then is refused).
- Followers and Following lists stay at `/u/{username}/followers` and `/u/{username}/following`.
- **Checked on production (Nov 27, iPhone, after PR #54, with migration 20261203000000 applied first):** a Stack opened from Profile showed `/stackapp/cities-to-travel-to` and filled the screen with no tab bar, and an old `/s/{id}` link landed on the same Stack at its readable address.

## Themed cards (agreed Nov 27, part 1 of showing the Finalize choices)

- [x] Feed cards look like the design's: a band in the Stack's theme with its emoji wallpaper, "🌮 7 picks" on the left and the time on the right; the author with Follow; the big title; the first 5 picks in the Stack page's style; then "See all 7 lines".
- [x] Follow on a feed card shows Following when you already follow the author.
- [x] Search results are the same feed cards.
- [x] Explore › Trending: a smaller band with the picks and the category, the first 3 picks, "+ 4 more lines", then Like, Save and Share.
- [x] Explore › Recently added: each Stack's theme as a small square with its emoji, "Maria · 7 picks", and the time.
- [x] Profile tiles: a strip in the Stack's theme with its emoji on top.
- [x] A Stack published before themes shows the theme its title suggests.
- [x] Follow on feed and search cards is an outline (agreed Nov 27, instead of the design's filled pink, so it doesn't dominate the card): pink text and border on white. Following is unchanged.
- [x] The feed card's bar matches the design: 48 px tall, Like, Save and Repost on the left, Share on the right.
- **Checked on production (Nov 27, after PR #56):**
  - Signed out, on an iPhone-size screen: feed, Explore (Trending, Recently added), search results and profile tiles show the themes, and nothing scrolls sideways at 320 px.
  - With a second account, a comment on "Test 23" stayed after signing out, and @stackapp got a notification for it.
  - Follow on a repost wasn't checked on production: it needs three accounts. The local tests cover it.

## Categories in Explore and search (agreed Nov 27, part 2 of showing the Finalize choices)

- [x] Explore uses the 12 categories, with their emoji and colour (design): 6 chips, then a dashed "More categories" that opens all 12 and scrolls to them.
- [x] Category boxes: 6, then "More categories · 6 more" and "Fewer categories". Each box shows its two most-liked Stacks, or "Nothing here yet · Be the first to add one".
- [x] Tapping a category shows only the Stacks whose author picked it in Finalize (choice 2A), at `/explore?cat=Food %26 Drink`. An empty one says "Nothing in Games & Hobbies yet".
- [x] Search also matches a category ("outdoors" finds Sports & Outdoors), and still the title, city, name and @username.
- [x] A Back button to the left of the search box while a search or category is open (no Cancel).
- [x] Trending shows the category the author picked. Older Stacks without one show none.
- Stacks published before categories existed aren't in any category until their author picks one in Finalize (Edit stack).
- **Checked on production (Nov 28, iPhone, after PR #58, with migration 20261204000000 applied first):** tapping a category, a category search ("drink") and Back worked. Found and fixed after (agreed Nov 28):
  - [x] Back returns to the same place on Explore, with the same categories open (it went to the top).
  - [x] The phone's back gesture while a category is still loading returns to Explore (it went to the Feed).
  - [x] "More categories · 6 more" and "Fewer categories" are centred.
  - [x] Recent searches drop down under the search box when you tap it, like Google, instead of a list on the page. Typing narrows them; × removes one; Clear empties them.
- **Checked on production (Nov 28, after PR #59), automated:** Chromium set up as an iPhone 15 Pro (Safari's user agent, 393×852, touch), from Feed › Explore, signed out. All 7 passed. Confirmed on iPhone Safari below.
  - Back button after a category loaded: back on Explore at the same place (scrolled 733 px, to Games & Hobbies), all 12 categories still open.
  - Swipe-back after a category loaded: the same.
  - Back button while the category was still loading (its request held 3 s, "Loading…" showing): the same, and Explore stayed open after the request finished.
  - Swipe-back while the category was still loading: the same.
  - Recent searches: not on the page. Tapping the search box listed "cities, tacos, drink", newest first. Tapping "tacos" ran it and closed the list.
  - × on "drink" removed it and kept the list open.
  - Clear closed the list and emptied it; it didn't come back on the next tap.
- **Checked on iPhone Safari (Nov 28, after PR #59):**
  - The Back button returned to the same place on Explore. Recent searches worked: picking one, × and Clear.
  - Swipe-back first did nothing on a category page. Retested from the very left edge of the screen, it worked every time:
    - Feed › Stack;
    - Feed › Profile, after a reload;
    - Feed › Explore;
    - search results ("drink");
    - the Food & Drink chip, after its Stacks showed and while it was still loading;
    - All 12 categories open, scrolled down, a box near the bottom: back to the same place.
  - The first failure didn't happen again, and the cause wasn't found. A swipe that starts slightly in from the edge is the likely explanation, but it's unproven.

## Feed

- [x] Going back to the Feed keeps your place (agreed Nov 28): the same Stacks loaded, even past the first page, at the same spot, for the back swipe and for Back on a Stack. Found on iPhone: it went to the top. Tapping Feed in the bottom bar still starts at the top.
- [x] Save & exit back to the Feed keeps the place too: the same feed (For you or Following), the pages loaded and the spot. The saved change shows on the card once the Feed has refreshed. The other feed keeps its pages.
- [x] Leaving while Following's first page is still loading, then coming back with Back: it loads again, instead of saying "Nothing here yet".
- **Checked on production (Nov 29, after PR #61):**
  - Automated, in Chromium set up as an iPhone 15 Pro, signed out: scrolled 1,546 px down the Feed and opened "Cities to Travel To". Swipe-back and Back on the Stack both returned to 1,546 px. Feed in the bottom bar (from Explore) started at the top.
  - On iPhone Safari: Feed › one of your Stacks › Edit stack › Finalize › Save & exit landed back at the same place in the Feed, with the change showing.

## Bottom bar (agreed Nov 29)

- [x] The design's dark floating pill: Home, Explore, Create (the yellow +), Profile, Inbox, in that order. The current tab is in yellow.
- [x] Feed is now called Home, and Notifications is now Inbox (the same page, now titled Inbox). Inbox's unread badge is pink and capped at "9+".
- [x] The Inbox page's heading and its browser tab title say Inbox ("Inbox · Stack").
- [x] Opening Inbox clears the badge (agreed Nov 29, like Instagram). New notifications keep their dot and stay under New until you tap them or Mark all read. One that arrives later brings the badge back. Found on iPhone: the badge stayed after opening Inbox, as the spec then said.
- **Checked on production (Nov 29, after PR #63), automated:** Chromium set up as an iPhone 15 Pro, signed out. All 4 passed.
  - The bar: Home, Explore, Create a stack, Profile, Inbox, as a 64 px dark pill, 14 px in from each side and 24 px above the bottom.
  - Tapping Explore, Profile, Inbox, then Home: each one is the only tab highlighted in yellow.
  - Create, signed out, opens sign-in with "Sign in or create an account to start a stack.", and stays on Home.
  - The Inbox page's title is "Inbox · Stack".
  - Not checked here: the unread badge, which needs a signed-in account with unread notifications.
- **Checked on iPhone Safari (Nov 29, after PR #65):** all worked.
  - Each tab turned yellow only while it was open.
  - Signed in, the yellow + opened the editor.
  - The pink badge showed the unread count. Opening Inbox, then Profile, cleared it and it stayed cleared, while the notifications still showed as new in Inbox.
- [x] The bar stays fixed and full size while scrolling (agreed Nov 29). Sliding it away while scrolling (PR #66) worked on iPhone but wasn't what was wanted, so it's undone; shrinking it while scrolling (PR #67) was dropped before merging. The wish behind it was Safari's own bars shrinking, which would need every screen to scroll as a whole page: left as it is.

## Create flow redesign (agreed Nov 29; pending implementation)

The [v4 plan](create-flow-v4-plan.md) is the active sequence for create/edit work. Existing checked sections above record earlier shipped behavior and production tests; they are not approval to retain superseded controls. The imported T1–T14 checklist is mapped to the delivery slices there.

- [x] Documentation handoff integrated from v4: versioned source/visuals, targeted spec updates, task order and unresolved decisions. Application slices below remain pending.
- [x] V1 Build opens directly, restores old steps and preserves owner-only autosave.
  - Finalize is visible and grey on the first Build screen, with the title focused and the empty pick selected (AC-1.1); it steps aside only while the caret is in a pick.
  - Automated, in Chromium set up as a phone, on the test environment: drafts 32/32 (new checks 9a–9e), picks 48/48, Finalize 23/23, publish checks 18/18, links 9/9. Sign-in: the 47 checks before its Google step passed, including Create running after sign-in; the Google step can't run on the test environment (as before this change).
  - Not checked on a real phone: the phone keyboard's return key and airplane mode (AC-10.2's network loss is covered by the lost-reply and failed-save checks).
- [x] V2 Selected card, toolbar and phone typing/deletion behavior.
  - The white selected card with the toolbar and tags tray under it; Return, Backspace, Done and tap-away as in the handoff; a toolbar Undo for the last removal (Q3, agreed Nov 29).
  - Undo brings back a heading's latest name before it was cleared (a shorter replacement, or a finished rename made by deleting words); a return sent while composing (IME) is ignored, as a key or as an input event.
  - Automated, in Chromium set up as a phone, on the test environment: build-typing 15/15 (new), drafts 32/32, picks 48/48, Finalize 23/23, publish checks 18/18, links 9/9.
  - Not checked on a real phone: the iOS and Gboard return keys (an input-event return is emulated). The Edit button and trash icons stay until V4.
- [x] V3 Optional Location sheet and city chip.
  - Location is optional and just a button: the sheet is its title, one line ("Location shows under the title and helps people find it in search.") and the city (agreed Nov 30: no place hint, no "It's not about a place").
  - Q5 resolved: Save sets the city and marks the Stack a place; Remove clears the city only. `is_place` stays for compatibility. Finalize has no place question.
  - Automated, in Chromium set up as a phone, on the test environment: location 11/11 (new; a city on its own makes a recoverable draft), Finalize 23/23, publish checks 18/18, build-typing 15/15, drafts 32/32, picks 48/48, links 9/9.
  - Not checked on a real phone. The city on Finalize's card came with V5.
- [x] V4 Drag, selected-section arrows and keyboard reorder; retire old controls together.
  - Drag shows the result as it happens: the rows it passes slide aside and a pink line marks where it lands (agreed Nov 30). A section heading moves by itself, by drag, Alt+↑/↓ and its ↑/↓ (agreed Nov 30).
  - The Edit button, Reorder and Delete modes, trash icons and Finalize › Order are gone.
  - Automated, in Chromium set up as a phone (mouse pointer), on the test environment: reorder 13/13 (new; includes cancelling an active drag and letting go during setup), picks 45/45, Finalize 23/23, publish checks 18/18, drafts 32/32, build-typing 15/15, location 11/11, links 9/9.
  - Not checked on a real phone: long-press and drag with a finger, alongside iOS text selection and scrolling.
- [x] V5 Expanding Finalize preview and bottom actions.
  - Finalize opens on the Stack's feed card with "This is how your Stack looks in feeds" (agreed Nov 30, replacing the Nov 29 visitor's-view Preview). It shows 5 picks, the feed's own number (Q10), and See all grows the same card. ‹ Edit and Publish at the bottom, with "Not saved · Retry" just above them when an autosave fails.
  - Automated, in Chromium set up as a phone, on the test environment: finalize-preview 12/12 (V5-11: a failed autosave on Finalize, Retry, refresh), finalize 23/23 (its Preview check 7 now reads the card; ‹ Edit replaces Back), picks 45/45 (7f now checks the card says "You say"), publish-checks 18/18 (5b: Not saved · Retry shows above Edit and Publish), location 11/11 (V3-7 reads the card's city), reorder 13/13 (V4-11 reads the card), drafts 32/32, build-typing 15/15, links 9/9, the three unit tests, tsc, and eslint (0 errors, 3 earlier warnings).
  - Not checked on a real phone.
- [x] V6 Theme, Privacy and Category attached panels.
  - Finalize's settings bar (THEME · PRIVACY · CATEGORY) shows each choice; a tab opens its panel on the bar over a dimmed card, and Done, the tab, the card or Escape closes it. Categories fill with their Explore colours (Q4 = B); a third toasts "Pick up to 2 categories. Remove one first."
  - Browser Back is unchanged (Q8 still open). Editing a published Stack shows Theme and Category only until V8.
  - Automated, in Chromium set up as a phone, on the test environment: settings-panels 14/14, finalize-preview 12/12 (V5-8/9/11 open the tabs), finalize 23/23 (theme, category and privacy steps open their tab; 4a reads the new toast; 14 ignores content clipped inside the sideways rows), picks 45/45, publish-checks 18/18, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, links 9/9, cards 22/22, the three unit tests, tsc, and eslint (0 errors, 3 earlier warnings).
  - Not checked on a real phone.
- [x] V7 Publish feedback and recovery through the new UI.
  - No red box: Publish is faded while something needs fixing and a tap toasts the first problem "(+N more)". A publish confirmed still a draft now shows the "Couldn't publish · safe as a draft" sheet with Try again and Keep editing; a failed save and an unknown status keep their own sheets. One publish at a time, however many taps.
  - The server already refused everything the app checks; V7 adds a check proving it (no migration).
  - Automated, in Chromium set up as a phone, on the test environment: publish-feedback 9/9, publish-checks 18/18 (checks 1–5 read the faded Publish and its toast instead of the red box; 6, 6b, 7d and 10 read the new safe-as-a-draft sheet), settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45, location 11/11 (V3-6 reads the toast), reorder 13/13, drafts 32/32, build-typing 15/15, links 9/9, cards 22/22, the three unit tests, tsc, and eslint (0 errors, 3 earlier warnings).
  - Not checked on a real phone or with a real airplane mode (the connection is cut in the browser).
- [x] V8 Publish edits with atomic settings, conflicts, stable identity and stable chronology.
  - Editing ends with Publish (content, theme, place, city, categories and privacy in one write, same address, no move in feeds or on the profile) and the Published screen. Two-device changes ask "This stack changed on another device" first. Save & exit and Save & share are gone.
  - Needs migration `20261206000000_publish_stack_edits.sql` before the app: see `docs/v8-release.md`.
  - Automated, in Chromium set up as a phone, on the test environment: edit-publish 14/14, publish-feedback 9/9 (V7-12 taps the faded Publish), publish-checks 18/18, settings-panels 14/14 (V6-12 has the Privacy tab and publishes), finalize-preview 12/12, finalize 23/23 (edits publish; 13 and 16 end with Done on the profile; 12a's old draft starts from the Stack's version), picks 45/45, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, links 9/9, cards 22/22 (14: the Stack keeps its place in For you), the three unit tests, tsc, and eslint (0 errors, 3 earlier warnings).
  - Not checked on a real phone or in production.
- [x] V8 follow-up: a two-device conflict answers instead of hanging on PostgREST 14.5 (`PT409` instead of `40001`; migration `20261207000000_edit_conflict_code.sql`, release steps in `docs/edit-conflict-release.md`).
- [x] V9 Share update removed across editor, banners and reachable backend paths.
  - The "Updated: note" banner is gone from feed cards and the Stack page, with its unused types and fields. No migration: nothing writes the old columns since V8, and older shares keep their place.
  - Automated, in Chromium set up as a phone, on the test environment: share-update 4/4, edit-publish 14/14, publish-feedback 9/9, publish-checks 18/18, settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, links 9/9, cards 22/22, explore 22/22, sign-in 79/79 (with the Google stand-in), the guard, callback and old-draft recovery tests, reconcile-guard, and the database tests (share_update_retired, drafts, pick_model, finalize, email_code_sign_in, gmail_alias_accounts, reconcile_email_keys). Build, tsc and eslint pass.
  - Not checked on a real phone or in production.
- [x] V10 Published screen and entry-point checks (implementation complete; real-device validation is the separate item below).
  - The Published screen already met V10 (new and edit paths, Share's address and privacy, Start another, Done); `published.e2e.mjs` 8/8 covers it with signed-out, second and blocked accounts and at 320–430 px and a desktop.
  - Full set on the final code: published 8/8, edit-publish 14/14, publish-feedback 9/9, publish-checks 18/18, settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45 (AC-12.2's links: checks 12–15), location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, share-update 4/4, links 9/9, cards 22/22, explore 22/22, sign-in 79/79, the guard, callback, old-draft recovery and reconcile-guard tests, and the 7 database tests.
  - Not checked on real iOS Safari or Android Chrome (no devices); Chromium emulation only.
- [x] One name for the `unlisted` setting on screen: **Invite Only** (decided Nov 30; it was "Unlisted" in Finalize and "Invite only" on the share sheet). The stored value stays `unlisted`. Checks, written before coding:
  - N-1: Finalize's Privacy panel offers Public, Invite Only and Private, and its tab reads 🔗 Invite Only (settings-panels V6-5, V6-8, V6-10, V6-12; the other suites that pick it).
  - N-2: at 320 px the tab's 🔗 Invite Only stays inside its tab (settings-panels V6-14).
  - N-3: an Invite Only Stack's share sheet says "Invite Only · only people with this link can view", and no "Unlisted" shows on the Published screen, the share sheet, the Stack page or Manage stacks (published V10-6).
  - The database still stores `unlisted` (edit-publish V8-3, settings-panels V6-5).
- [x] Browser and phone Back in the editor (Q8, decided Nov 30: the handoff's proposal): Build is Exit, Finalize is ‹ Edit, panels and sheets close first, nothing mid-publish. `back.e2e.mjs` 13/13; full set: back 13/13, published 9/9, edit-publish 14/14, publish-feedback 9/9, publish-checks 18/18, settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, share-update 4/4, links 9/9, cards 22/22, explore 22/22, sign-in 79/79, the 4 guard and unit tests and the 7 database tests. Real phones pending (phone checklist section 7).
- [x] Invite Only says plainly that anyone with the link can view (Nov 30; "only people with the link" read as restricted, and the toast said "link only"). Checks, written before coding:
  - W-1: Finalize's Invite Only option: "Hidden from your profile and discovery. Anyone with the link can view." (unchanged).
  - W-2: the "Who can see this stack?" sheet's Invite Only row: "Anyone with the link can view. Hidden from your profile, the feed and search"; choosing it toasts "Now invite only · anyone with the link can view" (the spec's wording).
  - W-3: the share sheet for an Invite Only Stack: "Invite Only · anyone with this link can view".
  - W-4: Manage stacks' Invite Only explanation starts "Anyone with the link can view."; no "only people with the link" left in the app.
  - Checked in published V10-6 (W-2, W-3) and by a search of `web/src` (W-4): published 9/9; in the full set above.
- [ ] Real-device validation of the whole create/edit flow (iOS Safari, Android Chrome): **pending**. Not done for any of V1–V10, which were verified in Chromium phone emulation only. Use `docs/phone-testing-checklist.md` and record results in its table. It includes the production two-device check for the edit-conflict fix.

## Finalize › Preview (agreed Nov 29, replaced by V5 on Nov 30)

- [x] ~~Preview shows only the opened Stack, as a visitor sees it: Follow, "{first name} says" before the tags (it said "You say"), and "Filter by tag, or tap any tag on a pick". The feed card preview from the earlier spec is dropped (PR #69).~~
  - Automated, on the test environment: picks check 7f passed (48/48), and all 23 Finalize checks.
  - Decided Nov 30: Finalize opens on the feed card (V5); the Preview page is gone.

## Later tasks

- **Editing at its own address** (spec: `/{handle}/{slug}/edit`): editing still opens at `/create?edit=…`.
- **The "+" format menu** by the current pick (Section, Numbered, Bulleted), deferred from 2d: the spec has it, the design doesn't.
- **Tablet:**
  - a centered column, max 680 px;
  - the link sheet and tags tray as centered dialogs, max 480 px.
- **Desktop** (most Proposed):
  - Build with a 360 px live preview from 1280 px up, or a Preview button below that;
  - v4 Finalize at wide widths awaits Q9; the older two-column settings layout is superseded;
  - v4 pointer drag/hover details await Q9; do not add the superseded trash control;
  - shortcuts: Alt+↑ / Alt+↓ to move a pick, Cmd/Ctrl+K for Link;
  - the link and tags as popovers;
  - wide-screen publish placement awaits Q9.
- **Link titles:** "Fetching link…", then the page title and site icon, falling back to the domain after 6 seconds.
- **Editing a published Stack:** "This stack changed on another device".
- **Remix:** a freshly suggested theme, and remixedFrom.
