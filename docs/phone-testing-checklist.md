# Phone testing checklist: create and edit flow

**Status: pending.** Implementation is complete (create flow v4, V1–V10) and verified in Chromium set up as a phone.
None of this has been checked on a real phone yet.

Each step names the automated check that already covers it in emulation (suite and check id). On the phone, look for
what emulation can't show: the real keyboard, touch dragging, the system share sheet, and a real loss of connection.

## Set-up
- Phones: one iPhone (Safari) and one Android phone (Chrome). Note each phone's model, OS version and browser version.
- Use production (stack-app-livid.vercel.app) with your own account, or a preview deployment. Delete the test Stacks
  afterwards.
- Allow about 20 minutes per phone. Mark each step ✓, ✗ (with a screenshot) or "couldn't test".

## 1. Create and type (keyboard)
1. Tap **+**. Build opens with the caret in the title and the keyboard up. (drafts 9a)
2. Type a title, then return: you go to the description. Return again: you're in the first pick. (drafts 9b)
3. In a pick: return in the heading → subheading; return in the subheading → a new pick. Return on an empty last pick
   removes it. (build-typing V2-1, V2-3, V2-10)
4. Backspace on an empty pick removes it, and the caret moves to the end of the pick above. (V2-5)
5. **Done** closes the pick; tapping elsewhere removes an empty pick. (V2-4)
6. Typing with autocorrect, predictive text and dictation behaves the same, with no doubled or lost picks. (V2-10b)
7. No contact or address suggestions appear above the keyboard in the pick fields. (picks 18a)
8. **Phone only:** the keyboard doesn't hide the selected pick, its toolbar or Done. The page doesn't jump when the
   keyboard opens or closes.

## 2. Links, location, reorder (dragging)
1. Add a second link to a pick: two link chips. A third is refused with "A pick can have up to 2 links…". Typing
   `https://fuunji.jp` in a heading becomes a link; "fuunji.jp" alone stays text. (picks 12–15, AC-12.2)
2. **Location**: set Mexico City; the chip shows under the description. Remove it. (location V3-3, V3-4)
3. Press and hold a pick, then drag it up and down a long list: it lifts, the other picks make room, a line shows where
   it'll land, and the list scrolls at the edges. Let go: the order sticks. (reorder V4-1, V4-11)
4. Drag a section heading: only the heading moves. (V4-4)
5. **Phone only:** while holding and dragging, the page doesn't scroll instead, no text gets selected, and no
   copy/paste menu or magnifier appears. Ending the drag with a second finger or a phone call cancels it cleanly. (V4-12)

## 3. Finalize and publish
1. **Finalize**: the card preview and the Theme, Privacy and Category bar. Each panel opens and closes with Done, by
   tapping outside, or with the tab. (settings-panels V6-3, V6-7)
2. With no title, **Publish** asks you to name the Stack. (publish-feedback V7-4)
3. Publish: "Your Stack is live" with Share your Stack, Start another stack and Done. (published V10-1)

## 4. Sharing
1. **Share your Stack**: the share sheet shows the Stack's address (`…/username/stack-name`). (V10-2)
2. **Phone only:** **Share…** opens the phone's own share sheet (Messages, WhatsApp and so on). The link you send opens
   the Stack on another phone, signed out.
3. **Save image(s)** saves the story picture(s) to Photos (iPhone) or Downloads/Gallery (Android).
4. Make a Stack **Private**, then Share: it asks you to change who can see it instead of sharing. (V10-6)
5. Choose **Invite Only** there. The row says "Anyone with the link can view…", the toast says "Now invite only · anyone
   with the link can view", and Share's sheet says "Invite Only · anyone with this link can view". The link opens on
   another phone, signed out. Finalize's Privacy tab reads 🔗 Invite Only. (W-2, W-3, V10-6, settings-panels V6-5)
6. **Start another stack**: a blank Build, with the caret in the title. **Done**: Profile › Stacks, with the new Stack
   first. (V10-3, V10-4)

## 5. Edit a published Stack
1. ⋯ › **Edit stack**: Build shows "Editing a published stack" with everything in it. (edit-publish V8-1)
2. Change a pick, go to Finalize, then Publish: the Published screen, on the same address. The Stack says "Updated" and
   keeps its place on your profile and in feeds. (V8-4, V10-5)
3. **Two devices** (also the production check for the conflict fix):
   - Start an edit on the phone and go to Finalize.
   - On another device, change the same Stack's privacy in its ⋯ menu.
   - Back on the phone, tap Publish: "This stack changed on another device" appears within about a second.
   - Tap **Cancel and keep editing**: your change is still there. Then **Replace with my version** publishes it. (V8-6, V8-7)

## 6. Connection loss
Use Airplane mode, or turn off Wi-Fi and mobile data.
1. Offline while typing: the status says **Not saved · Retry**, and leaving asks first. Back online, **Retry** saves:
   "Saved just now". (drafts 6a, settings-panels V6-13)
2. Offline, tap **Publish**: "Couldn't publish" with Try again and Keep editing, and nothing on screen is lost.
   Back online, Try again publishes **one** Stack. (publish-feedback V7-6, V7-7, V7-10)
3. Turn on Airplane mode just after tapping Publish (a lost reply). Back online, the app either shows "Your Stack is
   live" or says it's still a draft. Never two Stacks, never lost text. (drafts lost reply; V7-7)
4. The same for an edit: offline Publish says "Couldn't save your changes. Your edits are safe here." Back online,
   Try again publishes once. (edit-publish V8-8, V8-9)
5. **Phone only:** switch to another app for a minute mid-edit, and lock and unlock the phone. Coming back keeps
   everything, and a refresh reopens the draft where you were. (drafts 8c)

## 7. Back (browser Back, Android's back button and gesture, iPhone's swipe from the left edge)
Do each on both phones. On Android try both the button (or gesture) and Chrome's own back.
1. Build with something typed, then Back: "Draft saved" and Profile › Drafts, with the last thing you typed. Back
   again: where you were before the editor, not back into it. (back B-1)
2. A new, empty Build, then Back: the feed, with no draft. (B-2)
3. Finalize, then Back: Build, with everything kept. With a Theme, Privacy or Category panel open, the first Back only
   closes the panel. (B-4, B-5)
4. With the Location, Link or Name your Stack sheet open, Back closes it and keeps nothing typed in it. (B-6)
5. Editing a published Stack, Back on Build: to where you opened Edit; with a change, "Changes saved as a draft". (B-3)
6. Tap Publish and Back straight away: nothing happens, and it ends on "Your Stack is live" with one Stack. (B-8)
7. **Phone only:** iPhone's swipe-back shows the previous page sliding in while you swipe. Check it settles on what's
   listed above (for example Build after a swipe on Finalize), with no flash of another page and the keyboard closed.

## 8. Profile tabs and Connect (Profile v2 P2 + P3)

Signed in, on your own Profile, with at least a website and one social link in Edit links.

1. **Swipe the tab bar sideways** with a finger. It scrolls smoothly, and the page doesn't move sideways or bounce. A
   › shows at the right while tabs are hidden there, and a ‹ at the left after you scroll. (P2-2)
2. **Tap ›, then ‹.** The row slides about half a screen each way. With Reduce Motion on (iPhone: Settings ›
   Accessibility › Motion; Android: Remove animations), it jumps instead. (P2-2)
3. **Tap the half-hidden Connect.** It's selected and slides fully into view. Do the same for Stacks at the left end. (P2-3)
4. **Connect, tap the website row.** It opens in a new browser tab, and Stack stays open in the first tab. Tap a social
   row: it opens the app (Instagram, TikTok and so on) or its site. Tap Email: your mail app opens with your address
   filled in. (P3-1)
5. **Edit links, add a link, Save.** The keyboard doesn't cover the field you're typing in. After Save, the new link
   shows in Connect straight away. (P3-3)
6. **Buckets** shows your buckets as tiles, 3 per row, with ＋ New bucket last. Someone else's profile has a Buckets tab only when they have Public buckets. (P2-4, BP-1, BP-3)
7. **Back:** from the feed, open Profile › Connect › Edit links, then Back: the sheet closes and you're on Connect; Back
   again: the feed. Open a Stack from Saved, then Back: Saved again. Switch tabs a few times, then Back: the page you
   came from. (P2-7)
8. **Edit links (Connect › Edit links):**
   - Tap a username field: the keyboard doesn't cover the field. (The fields use the app's small text sizes; note whether the iPhone zooms in, and whether that's acceptable.)
   - Paste a profile link (say your Instagram) and tap away: it becomes @yourname.
   - In ADD A LINK, tap the type: the phone's own picker opens, listing only the types not used yet.
   - Paste a link and tap ＋ Add, or Return on the keyboard: the row appears in the card.
   - Rename a heading, then Save: Connect shows the new name, and each link opens. Email opens your mail app.
   - Cancel, and Back, after an edit: nothing changes. (EL-1 to EL-8)

9. **Profile header and counts (P1c):** your profile's top looks like the design (cream bar, ink line, pink dot, ink avatar
   with a shadow). No Stacks, Followers or Following counts show. Turn on ⋯ › Show stack and follower counts: all three
   appear for you and on your public profile (check from another phone or a private window). Turn it off again.

10. **Profile tiles (P4a):** Stacks, Saved, Reposts and Drafts show two square tiles per row like the design. Tap one: it
    opens (a draft opens in the editor). On Saved, tap the bookmark: the tile fades without opening; tap it again to
    re-save. Scroll each tab: nothing is cut off or spills sideways.

## Results

| Phone | OS and browser | Date | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| iPhone | iOS …, Safari | | | | | | | | | | |
| Android | Android …, Chrome | | | | | | | | | | |
