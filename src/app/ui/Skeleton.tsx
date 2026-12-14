/**
 * Loading frames. They show the instant a tab or row is tapped, while the server
 * renders the real screen, so the screen is never blank. Plain soft blocks, no text
 * to read, no spinner; the pulse only starts after a moment, so fast loads don't flicker.
 */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="page" aria-busy="true">
      <span className="sr">Loading</span>
      <div className="brand">
        <i className="sk" style={{ width: 72, height: 22 }} />
        <i className="sk" style={{ width: 80, height: 14 }} />
      </div>
      <div className="page-head">
        <i className="sk" style={{ width: 180, height: 30 }} />
      </div>
      <i className="sk sk-sect" />
      <ul className="rows" aria-hidden>
        {Array.from({ length: rows }, (_, i) => (
          <li key={i}>
            <span className="row">
              <i className="sk th" />
              <span className="mid">
                <i className="sk" style={{ width: `${70 - i * 7}%`, height: 15 }} />
                <i className="sk" style={{ width: "38%", height: 12, marginTop: 8 }} />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The review screen's frame: top bar, the post's space, caption lines, the two buttons. */
export function ReviewSkeleton() {
  return (
    <div className="focus" aria-busy="true">
      <span className="sr">Loading</span>
      <div className="fbar">
        <span className="ib" />
        <span className="ib" />
      </div>
      <div className="prog" />
      <p className="meta">
        <i className="sk" style={{ width: 160, height: 14 }} />
      </p>
      <div className="post">
        <div className="card">
          <i className="sk sk-post" />
        </div>
      </div>
      <div className="gap" />
      <div style={{ padding: "0 24px" }}>
        <i className="sk" style={{ width: "90%", height: 14 }} />
        <i className="sk" style={{ width: "60%", height: 14, marginTop: 8 }} />
      </div>
      <div className="acts">
        <span className="sec" style={{ opacity: 0.5 }}>
          Send back
        </span>
        <span className="pri" style={{ opacity: 0.35 }}>
          Approve
        </span>
      </div>
    </div>
  );
}
