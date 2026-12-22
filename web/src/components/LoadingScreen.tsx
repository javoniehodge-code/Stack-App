import shell from "./AppShell.module.css";
import TundraLogo from "./TundraLogo";
// Its styles are its own and load with every page (app/layout.tsx imports them): a tab's own stylesheet may not have
// arrived yet when this shows.
import s from "./LoadingScreen.module.css";

/**
 * What a tab (or a Stack) shows the moment it's tapped, while the server reads the page (Dec 22): the screen's own
 * header and grey shapes where its content will be. Before, a tap showed nothing until the page arrived.
 */
type Kind = "home" | "explore" | "inbox" | "profile" | "stack";

const B = ({ className }: { className: string }) => <span className={`${s.block} ${className}`} />;

function Rows({ count, dot = true }: { count: number; dot?: boolean }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={s.row}>
          {dot && <B className={s.dot} />}
          <div className={s.lines}>
            <B className={s.line} />
            <B className={`${s.line} ${s.short}`} />
          </div>
        </div>
      ))}
    </>
  );
}

export default function LoadingScreen({ kind }: { kind: Kind }) {
  return (
    <main className={shell.screen} aria-busy="true" aria-label="Loading">
      {kind === "home" && (
        <>
          <header className={s.homeHeader}>
            <div className={s.bar}>
              <TundraLogo size={24} />
              <B className={s.icon} />
            </div>
          </header>
          <div className={s.body}>
            <B className={s.toggle} />
            <B className={s.card} />
            <B className={s.card} />
          </div>
        </>
      )}
      {kind === "explore" && (
        <>
          <header className={s.exploreHeader}>
            <h1 className={s.exploreTitle}>Explore</h1>
            <B className={s.search} />
          </header>
          <div className={s.body}>
            <div className={s.tiles}>
              {Array.from({ length: 8 }, (_, i) => (
                <B key={i} className={s.tile} />
              ))}
            </div>
          </div>
        </>
      )}
      {kind === "inbox" && (
        <>
          <header className={s.inboxHeader}>
            <h1 className={s.inboxTitle}>Inbox</h1>
          </header>
          <div className={s.body}>
            <Rows count={7} />
          </div>
        </>
      )}
      {kind === "profile" && (
        <>
          <header className={s.profileBar}>
            <div className={s.profileRow}>
              <TundraLogo size={20} />
              <span className={s.icons}>
                <B className={s.icon} />
                <B className={s.icon} />
              </span>
            </div>
          </header>
          <div className={s.body}>
            <div className={s.hero}>
              <B className={s.avatar} />
              <B className={s.name} />
              <B className={s.handle} />
            </div>
            <div className={s.buttons}>
              <B className={s.button} />
              <B className={s.button} />
            </div>
            <div className={s.privateTiles}>
              {Array.from({ length: 4 }, (_, i) => (
                <B key={i} className={s.privateTile} />
              ))}
            </div>
            <B className={s.pills} />
            <B className={s.box} />
          </div>
        </>
      )}
      {kind === "stack" && (
        <>
          <div className={s.stackTop}>
            <div className={s.stackBar}>
              <B className={s.round} />
              <span className={s.icons}>
                <B className={s.round} />
                <B className={s.round} />
              </span>
            </div>
            <B className={s.emoji} />
            <B className={s.title} />
          </div>
          <div className={s.body}>
            <B className={`${s.line} ${s.short}`} />
            <Rows count={6} dot={false} />
          </div>
        </>
      )}
    </main>
  );
}
