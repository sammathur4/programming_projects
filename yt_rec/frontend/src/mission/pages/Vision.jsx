import { useApp } from '../store';
export default function Vision() {
    const { base, settings } = useApp();
    const override = settings?.vision_board_url;
    const url = override || `${base}/vision-board/index.html`;
    return <div className="card pad">
    <h3>Vision Board</h3>
    <p className="muted">The vision board is served by the backend. Open it in a new tab, or set an override in Settings (`vision_board_url`).</p>
    <div className="row" style={{ marginTop: 12 }}>
      <a className="btn primary" href={url} target="_blank" rel="noreferrer">Open vision board</a>
      <span className="muted" style={{ fontSize: 12 }}>{url}</span>
    </div>
  </div>;
}
