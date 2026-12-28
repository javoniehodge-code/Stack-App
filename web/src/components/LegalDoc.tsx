import { LEGAL } from "@/lib/legal";
import s from "./LegalDoc.module.css";

export type LegalKind = "terms" | "privacy";

export const LEGAL_TITLES: Record<LegalKind, string> = {
  terms: "Tundra Terms of Service",
  privacy: "Tundra Privacy Policy",
};

/** A fact from lib/legal.ts, or a marked gap while it's missing (previews only: production builds refuse gaps). */
function Fact({ k, gap }: { k: keyof typeof LEGAL; gap: string }) {
  const v = LEGAL[k];
  if (!v) return <mark className={s.gap}>[{gap}]</mark>;
  return <>{v}</>;
}

function Email() {
  const v = LEGAL.email;
  if (!v) return <Fact k="email" gap="contact email" />;
  return <a href={`mailto:${v}`}>{v}</a>;
}

/**
 * The Terms of Service or the Privacy Policy, short enough to read on a phone (Dec 28). One text for /terms, /privacy,
 * Settings › Terms and privacy policy, and the sign-up sheet, so they can't drift apart.
 */
export default function LegalDoc({ kind, title = true }: { kind: LegalKind; title?: boolean }) {
  return (
    <article className={s.doc}>
      {title && <h1 className={s.title}>{LEGAL_TITLES[kind]}</h1>}
      <p className={s.date}>
        Effective date: <Fact k="effective" gap="effective date" />
      </p>
      {kind === "terms" ? <Terms /> : <Privacy />}
    </article>
  );
}

function Terms() {
  return (
    <>
      <p>
        You can reach Tundra at <Email />.
      </p>
      <p>Tundra helps you make and share short lists called Stacks. When you create an account, you agree to these rules.</p>

      <h2>Your work is yours</h2>
      <p>You own the original words you write. You give Tundra permission to store your Stacks and show them based on the setting you choose:</p>
      <ul>
        <li>
          <b>Public:</b> Anyone can see the Stack and find it on your profile.
        </li>
        <li>
          <b>Invite Only:</b> Anyone with the link can open it and pass the link along. It won’t appear on your profile, in the feed or in Tundra search.
          If someone reposts it, people who follow them can see it too.
        </li>
        <li>
          <b>Private:</b> Only you can open the Stack in the app.
        </li>
      </ul>

      <h2>Saving an item makes a copy</h2>
      <p>If someone saves an item from your Stack to one of their lists, their copy can stay there even if you later edit, hide or delete your Stack.</p>

      <h2>Treat people fairly</h2>
      <p>
        Don’t threaten, bully, trick or spam people. Don’t pretend to be someone else, share someone’s private information without permission, or post
        work you don’t have the right to share. We may remove content or close accounts that break these rules. If you see a problem, report it in the
        app or email us at <Email />.
      </p>

      <h2>Check outside links</h2>
      <p>Creators choose the links in their Stacks. Tundra doesn’t run those websites or promise that every recommendation is correct.</p>

      <h2>Tundra is in beta</h2>
      <p>Features may change, and parts of the app may sometimes stop working.</p>
    </>
  );
}

function Privacy() {
  return (
    <>
      <p>
        For privacy questions, email Tundra at <Email />.
      </p>

      <h2>What do we keep?</h2>
      <p>
        When you create an account, we keep your email address, your password (scrambled so no one can read it) and the details you add to your profile.
        We store the Stacks you make, the items you save to your lists, and any reports or emails you send us.
      </p>

      <h2>Why do we keep it?</h2>
      <p>We use this information to sign you in, save your work, show your Stacks to the people you choose, fix problems and keep Tundra running.</p>

      <h2>What can people see?</h2>
      <p>
        Your profile is public. Each Stack can be Public, Invite Only or Private. People don’t need an account to read a Public Stack, or to open an
        Invite Only one if they have its link. Your lists are only for you.
      </p>

      <h2>Who helps us?</h2>
      <p>
        Vercel runs our website. Supabase helps you sign in and stores your content. Resend sends account emails, like sign-in codes and password
        resets, to your email address. If you sign in with Google, Google shares your name, email address and profile photo with us. If you follow a link to another
        website, that site has its own privacy rules.
      </p>

      <h2>What gets recorded when you visit?</h2>
      <p>
        During the beta, Tundra hasn’t added its own tools to track which pages you visit. The services that run Tundra may still keep records to keep
        the app safe and fix problems. These can include your IP address, what browser you used, which page you opened, or when you signed in.
      </p>
      <p>
        Your browser also keeps a few things on your device: a cookie that keeps you signed in, a draft you start before signing in, and choices like
        light or dark.
      </p>

      <h2>What if you want to leave?</h2>
      <p>
        You can delete your account in Settings, under Account and sign-in. Your account is hidden right away, and you have 30 days to change your
        mind by signing back in. After that we erase your profile, photo, Stacks, drafts, lists, comments, likes and follows. A remix someone made of
        your Stack stays with them. Reports you sent stay with us without your name on them, and reports about your Stacks or comments can stay so we
        can keep Tundra safe. For help, email <Email />.
      </p>
      <p>If someone saved one of your items before you deleted it, they can still have their saved copy.</p>

      <h2>What happens to backups?</h2>
      <p>
        We make a backup of our database each day in case something goes wrong. We can restore backups from the past 7 days. If you delete something,
        an older backup may still have a copy.
      </p>
    </>
  );
}
