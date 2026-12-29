# Tundra: Give feedback (beta)

Add a way to give feedback to Tundra during the beta. The goal is to learn where people get stuck, what they wish they could do, and what already works well enough to keep them coming back.

Match the images in `images/` for layout. This file wins on behavior. The names, Stacks and messages in the images are examples, so keep the real content. Don't change anything else.

- `01-stack-mobile.png`, `02-stack-desktop.png`: the button on an expanded Stack
- `03-profile-mobile.png`: the button on a profile
- `04-form-mobile.png`: every state of the form
- `05-form-desktop.png`: the form on desktop
- `feedback-symbol.svg`: the button's symbol

## Where it lives

**Expanded Stack, mobile and desktop**
- Put a **Feedback** button (the symbol plus the word) at the top right, where share is now. It's 40px tall with fully rounded ends, and uses the Stack's own color with dark text, as share does today.
- Move share into the bottom row, right after repost, in the same grey style as the other buttons there. On mobile, everything stays on one line with Select.
- What sits to the right of Feedback stays as it is today: ⋯, or Sign in when signed out.

**Profiles, mobile and desktop**
- Add the same button in grey, directly left of share. Share stays where it is. Nothing else on the profile changes, including Follow, Edit profile and Connect.

**Settings**
- Add a "Give feedback" row under Support, with the same symbol.

**Everywhere**
- All of these open the same form. Show the button on people's own Stacks and profiles too, because the feedback goes to Tundra, not to the creator.
- Signed-out visitors can send feedback without creating an account.
- Keep feedback separate from Report, and preserve the existing reporting permissions.

## The form

A bottom sheet on mobile and a centered 480px pop-up on desktop, using the app's existing sheet and pop-up. It's one screen with the heading "What would you like to share?" and three choices:

| Choice | Question above the text box |
|---|---|
| 🧩 I got stuck | What were you trying to do, and what happened? |
| 💡 I have an idea | What would you like to do with Tundra that's hard to do today? |
| 🎉 Something worked well | What did Tundra help you do? |

- At first, only the choices and a dimmed Send feedback button show. Picking a choice shows its question, one text box and the contact checkbox.
- Require a choice and a message that isn't blank. If someone changes their choice, keep what they've typed.
- Add an optional checkbox, unchecked by default: "You can contact me about this."
  - Signed in and checked: use their account email, and show "We'll use [email], only about this message."
  - Signed out and checked: show a required email field, with "Only for replying about this message."
  - Unchecked: don't attach an email to the submission.
  - Permission covers follow-up on that message only.
- Use one **Send feedback** button. Prevent duplicate submissions from a double tap.
- After it saves, show "Thanks for helping us improve Tundra." and a **Done** button that returns them to where they were.
- If sending fails, keep their text, show "That didn't send. Your message is still here." and change the button to **Try again**.

## Team inbox

- Store submissions in Supabase and show them in a private Feedback section of the existing admin area.
- Show the choice, message, date, follow-up permission, and the email only when permission was given.
- Each submission starts as New. An admin can mark it Reviewed and optionally tag the task: Create, Publish, Share, Read or Save. These tags are for the team, so don't add another question to the form.
- The inbox isn't pictured. Use the admin area's existing style.

## Keep it small

- Reuse the app's existing styles, admin permissions and spam protection.
- Validate submissions on the server. Only authorized admins can read or manage them.
- Don't add ratings, screenshots, reminders, email notifications, or device and browsing data collection.

## When done

- Check light and dark, on phone and desktop, signed in and signed out.
- Check that the form works with a keyboard and a screen reader, and that the phone keyboard doesn't cover Send feedback.
- Confirm that a signed-out visitor and a regular signed-in user can't read any submissions.
- Confirm that an unchecked box saves no email.
- List anything you couldn't finish.
