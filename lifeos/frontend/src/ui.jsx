import { useEffect, useRef, useState } from "react";

export function Button({ variant = "default", size = "md", className = "", children, ...rest }) {
  return <button className={`ui-btn ui-btn--${variant} ui-btn--${size} ${className}`.trim()} {...rest}>{children}</button>;
}

export function IconButton({ label, variant = "ghost", size = "md", children, className = "", ...rest }) {
  return <button className={`ui-btn ui-icon-btn ui-btn--${variant} ui-btn--${size} ${className}`.trim()} aria-label={label} title={label} {...rest}>{children}</button>;
}

export function Input({ className = "", ...rest }) { return <input className={`ui-input ${className}`.trim()} {...rest} />; }
export function Select({ className = "", ...rest }) { return <select className={`ui-input ui-select ${className}`.trim()} {...rest} />; }
export function Textarea({ className = "", ...rest }) { return <textarea className={`ui-input ui-textarea ${className}`.trim()} {...rest} />; }

export function Field({ label, hint, htmlFor, children, className = "" }) {
  return (
    <label className={`ui-field ${className}`.trim()} htmlFor={htmlFor}>
      {label && <span className="ui-field__label">{label}</span>}
      {children}
      {hint && <span className="ui-field__hint">{hint}</span>}
    </label>
  );
}

export function Panel({ title, subtitle, actions, children, className = "", ...rest }) {
  return (
    <section className={`ui-panel ${className}`.trim()} {...rest}>
      {(title || actions) && (
        <header className="ui-panel__head">
          <div className="ui-panel__titles">
            {title && <h2 className="ui-panel__title">{title}</h2>}
            {subtitle && <p className="ui-panel__sub">{subtitle}</p>}
          </div>
          {actions && <div className="ui-panel__actions">{actions}</div>}
        </header>
      )}
      <div className="ui-panel__body">{children}</div>
    </section>
  );
}

export function Card({ children, className = "", ...rest }) {
  return <div className={`ui-card ${className}`.trim()} {...rest}>{children}</div>;
}

export function SectionTitle({ children, hint, actions }) {
  return (
    <div className="ui-section-title">
      <div><h3>{children}</h3>{hint && <span className="ui-muted">{hint}</span>}</div>
      {actions && <div className="ui-row">{actions}</div>}
    </div>
  );
}

export function Tabs({ items, value, onChange, label = "Sections", className = "" }) {
  return (
    <div className={`ui-tabs ${className}`.trim()} role="tablist" aria-label={label}>
      {items.map((item) => {
        const id = item.id ?? item;
        const text = item.label ?? item;
        const active = String(id) === String(value);
        return (
          <button key={id} type="button" role="tab" aria-selected={active}
            className={`ui-tab${active ? " is-active" : ""}`} onClick={() => onChange(id)}>
            {text}{item.count != null && <span className="ui-tab__count">{item.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Pill({ tone = "neutral", children, className = "", title }) {
  return <span className={`ui-pill ui-pill--${tone} ${className}`.trim()} title={title}>{children}</span>;
}

export function Stat({ label, value, hint, tone }) {
  return (
    <div className={`ui-stat${tone ? ` ui-stat--${tone}` : ""}`}>
      <span className="ui-stat__label">{label}</span>
      <strong className="ui-stat__value">{value ?? "—"}</strong>
      {hint && <span className="ui-stat__hint">{hint}</span>}
    </div>
  );
}

export function StatGrid({ children, className = "" }) {
  return <div className={`ui-stats ${className}`.trim()}>{children}</div>;
}

export function ProgressBar({ value, label = "Progress", tone }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className={`ui-progress${tone ? ` ui-progress--${tone}` : ""}`} role="progressbar"
      aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin="0" aria-valuemax="100">
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Empty({ title, hint, action }) {
  return (
    <div className="ui-empty" role="status">
      <span className="ui-empty__mark" aria-hidden="true">◇</span>
      <strong>{title}</strong>
      {hint && <p>{hint}</p>}
      {action}
    </div>
  );
}

export function Banner({ tone = "error", children, onDismiss }) {
  return (
    <div className={`ui-banner ui-banner--${tone}`} role={tone === "error" ? "alert" : "status"}>
      <span>{children}</span>
      {onDismiss && <IconButton label="Dismiss message" onClick={onDismiss} size="sm">✕</IconButton>}
    </div>
  );
}

export function Toast({ children }) {
  return <div className="ui-toast" role="status" aria-live="polite" aria-atomic="true">{children || ""}</div>;
}

export function useToast(ms = 2200) {
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), ms);
    return () => clearTimeout(id);
  }, [toast, ms]);
  return [toast, setToast];
}

export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button type="button" className={`ui-toggle${checked ? " is-on" : ""}`} role="switch"
      aria-checked={!!checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

export function Skeleton({ count = 1, className = "" }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className={`ui-skeleton ${className}`.trim()} aria-hidden="true">
      <span className="ui-skeleton__line w70" /><span className="ui-skeleton__line w45" /><span className="ui-skeleton__line w30" />
    </div>
  ));
}

export function Spinner() { return <span className="ui-spinner" role="status" aria-label="Loading" />; }

export function Toolbar({ children, className = "" }) {
  return <div className={`ui-toolbar ${className}`.trim()}>{children}</div>;
}

export function Modal({ open, title, onClose, children, footer, width }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="ui-modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="ui-modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} style={width ? { maxWidth: width } : undefined}>
        <header><h2>{title}</h2><IconButton label="Close dialog" onClick={onClose}>✕</IconButton></header>
        <div className="ui-modal__body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

export function Copyable({ children }) { return <code className="ui-code">{children}</code>; }
