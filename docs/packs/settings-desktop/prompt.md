# Tundra: connect the settings list and its panel (desktop)

On desktop, make it obvious which setting is open and that the content on the right belongs to it. This changes the desktop layout and style of Settings only. Mobile stays as it is, and so does everything the settings do.

Match the images. The accounts and Terms text in them are examples, so keep the real content.

- `images/01-account-light.png`: a setting open
- `images/02-blocked-accounts-light.png`: one further down the list
- `images/03-account-dark.png`: dark mode
- `images/04-long-page-top.png`, `images/05-long-page-scrolled.png`: content that's longer than the screen

## The list

- Remove the boxes, symbol backgrounds and arrows from the rows, so the only shape is the open setting. Keep the group names, the symbols, the remix switch and Log out.
- The open setting is a solid row, 52px tall with 15px rounded corners, with a bold name.
  - Light: `#17131f` background, white text and symbol
  - Dark: `#f4f1f8` background, `#17131f` text and symbol
- Other rows get a light grey fill on hover and a clear keyboard focus ring.
- Give feedback opens its pop-up and the remix switch just switches, so neither becomes the open setting.

## The panel and the line

- The panel has a 2px outline in the same color as the open row, and 26px rounded corners.
- A 2px line in that color joins the middle of the open row to the panel's edge, with no gaps. It moves with the open row.
- The panel's title matches the setting's name.

## Height and scrolling

- The panel is at least as tall as the list. It grows with its content until it's 24px from the bottom of the window.
- After that, only the content inside the panel scrolls. The outline, the panel's title (with any switch beside it), the list and the line all stay in place.
- Show a thin line under the title once the content has scrolled, and a soft fade at the bottom while there's more to read.
- Opening a different setting starts it at the top.
- If the window is too short to fit the list, the list scrolls on its own, and the line still meets the open row. Hide the line while that row is scrolled out of view.
- Scrolling inside the panel has to work with a keyboard too.

## When done

- Check every setting in light and dark, at 1280, 1440 and 1920px wide, and in a short window about 600px tall.
- Check narrower windows where the layout changes to the phone version. Nothing there should be different.
- List anything you couldn't finish.
