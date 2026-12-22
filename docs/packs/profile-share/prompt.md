# Prompt · Profile share image and one-view share sheet

Read `profile-share-spec.md` and look at the pictures in `images/`.

**Don't change how Stacks look anywhere.** Stacks on `main` were recently changed; leave the Stack page, feed cards and Stack share images exactly as they are. The only Stack-related change is the share sheet's frame (no tabs, three buttons).

Start from current `main` on a new branch. Before writing code:
1. Tell me where the profile share image and the share sheet live now, and anything that differs from what the spec assumes.
2. Tell me how the Stack share images page today, so we keep it unchanged.

Build it in one pull request: the new profile share image, and the share sheet with no tabs and three buttons (Share, Save image, Copy link) for profiles, Stacks and buckets.

When done, send phone-width screenshots of Share profile before and after Copy link next to `02` and `03`, the saved profile image next to `01`, and Share Stack to show the Stack image is unchanged. Run the affected suites and send the Vercel preview link.
