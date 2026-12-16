# Create and publish a Stack

[Functional spec — Flow 1](../stack-spec.md#flow-1-create-and-publish-a-stack) defines the editor, validation, and publish behavior for Party Mode.

1. Start from **Create**, an existing draft, or **Remix**. Asks and answering an Ask are retired by Profile v2 (Agreed Nov 30). Signed out, **Create** opens the editor too, as a guest draft (below); Remix, Duplicate and editing a published Stack still need sign-in.
2. **Build:** opens with the caret in the title (60), optional description (160) and one empty selected numbered pick. Up to five sections (title 40) and 15 picks; each heading 80, optional subheading 100, up to three tags (20 each), and two links. Enter moves heading → its subheading → next existing pick, adding only at a section's end. Done closes; empty picks are pruned. Backspace removes blank picks and section headings. Long-press drag preserves stable IDs and a selected section has ↑/↓. Location sets one optional city (80) for the Stack.
3. **Finalize:** an expanding feed-card preview on cream, with theme only on its band and badge. Theme, Privacy (Public default) and Category (optional, up to two) open attached panels. ‹ Edit keeps all content and returns to Build.
4. **Publish:** requires a title, at least one pick, valid section titles/content and valid limits. The server enforces those rules. Build marks problems; faded Publish explains the first on tap. Missing title opens the title sheet. Confirmed publication consumes the draft and shows Share your Stack, Start another stack and Done.


There are no standalone paragraphs or rich-text blocks. Typed or pasted line breaks become spaces. Counters help users fix over-limit text, and the editor preserves input while they correct it.

## Drafts and failures

- Autosave to an owner-only server draft about one second after changes, starting with the first character. Show **Saving…**, **Saved just now**, or **Not saved · Retry**. Refresh restores the last saved step and content.
- Closing an empty editor creates no draft. Closing with content retains the draft and opens Profile › Drafts.
- A failed save keeps input and offers retry. After a publish response is lost, use the existing server status check. Offer continued editing only after the server confirms the draft outcome; unknown status offers Check again with editing closed. Retrying must not duplicate a Stack or consume unconfirmed work.
- See [Stack visibility](stack-visibility.md) for where the published Stack appears.

## Guest create (signed out)

- Signed-out visitors build a whole Stack in the same editor, with the same limits, Finalize and preview. It looks exactly like the signed-in editor. Nothing is sent to the server, and no one else can see it.
- One guest draft per browser, kept only on this device (localStorage) and saved as they type. A refresh, or **Create** on a later visit, reopens it. **Save draft** shows **Saved on this device**. When the browser can't keep it (storage off or full), the error spot shows **Not saved on this device** and leaving the page asks first.
- **Exit** with content asks **Keep this draft?**: **Keep on this device**, **Discard draft** or **Keep editing**. Discard is the only way to start a fresh one. There is no expiry.
- **Publish** asks: "Create an account or sign in to publish your stack." It first saves the latest content on this device. If that fails, it offers no sign-in: Google would leave the page and lose the work. The editor stays open and explains the storage problem. It uses the usual Google and email-code sign-in, including new accounts.
- After sign-in, the draft is saved to the account once, under its own id, so retries and reloads can't make a second draft and no other draft is touched. The copy on this device is removed only after that save succeeds. The editor returns to Finalize at the draft's address and says "Saved to your account. Tap Publish when you're ready." Nothing publishes until Publish is tapped again.
- If the save fails, the device copy stays and **Not saved · Retry** saves it again.
- Signed in with a guest draft still on this device, **Create** moves it to Drafts and opens it ("Your draft from before you signed in is now in your Drafts.").
- Status (Dec 16): built; `web/e2e/guest-create.e2e.mjs` passes (38 checks).
