# Tundra: new logo symbol

Replace the gold bookmark in the Tundra logo with the two notes in `tundra-notes.svg`. The word "Tundra" keeps its current font, size, weight and color.

The images show how it should look. The names, Stacks and numbers in them are examples, so keep the real content.

- `images/01-feed-light.png`, `images/02-feed-dark.png`: mobile feed
- `images/03-desktop.png`: desktop menu
- `images/04-profile-signed-out.png`: a profile when signed out, on mobile

## The symbol

- Use the SVG as it is: pink `#e0257f` front note, gold `#f6c45d` back note, white lines. The colors are the same in light and dark.
- The gap between the two notes is transparent, so it works on any background. Don't fill it in.
- Put it to the right of the word, vertically centered, where the bookmark is now. It's about 1.15 times the word's font size, so 27px next to a 23px word. The space between them is about a quarter of the font size.
- The SVG uses a mask with an ID. If the logo appears more than once on a page, give each copy its own ID.
- The logo's label for screen readers stays "Tundra". The symbol itself is decorative.

## Where to change it

- Everywhere the logo appears in the app: the mobile header, desktop menu, narrow desktop menu (symbol only), signed-out pages, sign-in screens and loading or error pages.
- Emails that show the logo.
- Images made for sharing and link previews that show the logo.

## Leave alone

- **The favicon, browser tab icon and home screen icon.** Those come later.
- The Save button's bookmark symbol. It isn't part of the logo.
- Everything else.

## Signed out, on phones

This only applies if the Feedback button from `claude-code-feedback-pack` is built. When signed out, the logo, Feedback, share and Sign in don't all fit in one row on a phone. There, show Feedback as just its symbol in a 38px circle, with the label "Give feedback" for screen readers. It keeps the word when signed in, and on desktop.

## When done

- Check light and dark, on phone and desktop, signed in and signed out, including a 375px wide phone.
- Search the code for the old bookmark logo and list anywhere it's still used, including the favicon files you left alone.
