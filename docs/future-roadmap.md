# Future Roadmap

## Before public launch

Not needed for the beta, but do these before a big public launch.

- [ ] **Move auth emails to a dedicated sender (e.g. Resend).** Sign-in and recovery codes currently go out through Supabase custom SMTP on smtp.gmail.com, from the tundra-app.com Google Workspace address. Google caps how many emails an account can send a day, so a launch-day spike could stop codes from arriving. Set up Resend (or similar) on tundra-app.com, add its DNS records in Vercel, point Supabase's SMTP settings at it, and check that codes still land in the inbox.

## Bucket lists: updates to saved items

### Proposed future behavior

- Published changes to a saved item show an **Update available** indicator.
- Users can review changes and choose **Apply update** or **Keep my version**.
- Applying updates preserves bucket-list placement and completion status.
- Keeping a version dismisses that update; later changes may prompt again.
- Repeated changes combine into one pending update showing the latest version.
- Notifications are optional per saved item.
- Saved copies remain if the source is deleted or becomes inaccessible; further updates stop.
- Reordering items or renaming stacks does not break the source connection.
