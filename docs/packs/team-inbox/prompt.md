# Tundra: Team inbox (reports and feedback)

Clean up the private admin area. Reports and Feedback become one page called **Team inbox**, in the same style as the rest of the app.

Match the images for layout. This file wins on behavior. The images are in dark mode, but light has to work too. Most names and messages in them are examples, so keep the real data.

- `images/01-reports.png`: the reports list
- `images/02-report-open.png`: an open report
- `images/03-hide-reason-desktop.png`, `images/06-hide-reason-mobile.png`: the pop-up for hiding something
- `images/04-feedback.png`: the feedback list
- `images/05-mobile.png`: four mobile screens, including a comment report

**This changes layout and wording only.** Keep the existing data, admin permissions, report rules, history and server checks. Don't change how people report things.

If the Feedback inbox from `claude-code-feedback-pack` isn't built yet, build it in this design. If it is, move it here.

## Page layout

- **Desktop:** use the normal page layout, with the menu on the left and content starting where it does on other pages, up to 1080px wide. Remove the narrow centered column and the lines on each side of it.
- **Back button:** use the same round one as the rest of the app. Remove the extra "All reports" link.
- **Top:** Back, then the title "Team inbox", then a Reports / Feedback switch with the number of open items in each.
- Old links to a report or to the reports page should still work.

## Reports list

- Filters: **Open**, **Resolved** and **Dismissed**. Open includes both New and In review, and each report shows which one it is as a label.
- Sort by the most recent report first.
- Each row shows, in this order:
  1. The reason and what was reported, like "Impersonation · Stack"
  2. What the person wrote. With several reports, show the latest. If nobody wrote anything, leave this line out.
  3. The Stack title, comment text or profile name, who it's by, and the number of reports if there's more than one
- Desktop rows also have a symbol for Stack, comment or profile. The label and date go on the right.
- The whole row opens the report.

## An open report

In this order:

1. Labels: status, type (Stack, Comment or Profile), and the number of reports if there's more than one
2. A plain title: "This Stack was reported for impersonation." If there are several different reasons, use the most common one and show each person's reason with their message.
3. **What the person said** (or "What people said"): the message, who sent it and when. Show two, then "Show more". If someone didn't write anything, show just their reason.
4. **The reported Stack**, comment or profile, as it looks in the app, with an Open link. Long Stacks show three items, then "Show all". A comment also says which Stack it's on.

**What should happen?**

- **Hide this Stack** (or comment, or profile) opens the pop-up. Use whichever actions exist today for that type. If one doesn't exist, don't add it. List it at the end.
- **Keep it up** moves the report to Dismissed. Nothing changes for the author.
- If something is already hidden, show that clearly, and keep the option to bring it back if there is one today.

**Where it goes**

- Desktop: a 348px column on the right with the decision first, then Status and Reviewer, Team notes, and History (closed by default).
- Mobile: the two decision buttons stay at the bottom of the screen. Status, Reviewer, notes and history sit in one row that opens.

## Hiding something

- The pop-up asks "Why are you hiding it?" A reason is required, and the button stays dimmed until there is one.
- After hiding, the report moves to Resolved, and the reason is saved in the history.
- If it fails, keep the text and let them try again.

## Feedback list

- Filters: **New** and **Reviewed**. Newest first.
- Each item shows the choice and its emoji, the full message, the date, and the email only when permission was given. Otherwise it says "No follow-up."
- Tags (Create, Publish, Share, Read, Save) and **Mark reviewed** work right in the list. There's no separate page to open. Reviewed items can be moved back to New.

## Style

- Use the app's existing colors, rounded cards, buttons and pop-ups. Cards have a soft fill and no border.
- The only pink buttons are the ones that hide something. No red.
- When a list is empty, say so simply: "No open reports" or "No new feedback."

## When done

- Check light and dark, on phone and desktop, using a keyboard and a screen reader.
- Check a Stack report, a comment report, a profile report, one with several reports, and one with no message.
- Confirm that people who aren't admins still can't open any of these pages.
- Test hiding with test content only, not a real person's Stack.
- List anything you couldn't finish.
