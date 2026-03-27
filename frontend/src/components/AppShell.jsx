import { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Button, Icon, IconButton } from "./ui";

const NAV_ITEMS = [
  { to: "/", label: "Overview", icon: "dashboard", short: "Home" },
  { to: "/contacts", label: "Contacts", icon: "contacts", short: "People" },
  { to: "/inbox", label: "Inbox", icon: "inbox", short: "Inbox" },
  { to: "/compose", label: "Compose", icon: "compose", short: "Write" },
  { to: "/campaigns", label: "Campaigns", icon: "campaigns", short: "Launch" },
];

export function AppShell({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(e) {
      const tag = document.activeElement?.tagName?.toLowerCase();
      const isEditing = tag === "input" || tag === "textarea" || document.activeElement?.isContentEditable;

      // Ctrl+K or Cmd+K → go to compose
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        navigate("/compose");
        return;
      }

      // I (when not editing) → go to inbox
      if (!isEditing && e.key === "i" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        navigate("/inbox");
        return;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigate]);

  return (
    <div className="shell">
      <aside className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
        <div className="brand-block">
          <div className="brand-mark">
            <Icon name="spark" className="icon-medium" />
          </div>
          <div>
            <p className="brand-title">EAOS</p>
            <p className="brand-subtitle">Email Automation OS</p>
          </div>
        </div>

        <nav className="nav-stack">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              className={({ isActive }) =>
                `nav-link ${isActive ? "nav-link-active" : ""}`.trim()
              }
              end={item.to === "/"}
              onClick={() => setMobileMenuOpen(false)}
              to={item.to}
            >
              <Icon className="icon-small" name={item.icon} />
              <div>
                <span>{item.label}</span>
                <small>{item.short}</small>
              </div>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="status-card">
            <span className="status-dot" />
            <div>
              <strong>AI pipeline live</strong>
              <small>Gemini and Gmail orchestration ready</small>
            </div>
          </div>

          <div className="keyboard-hints">
            <div className="keyboard-hint">
              <kbd>Ctrl+K</kbd>
              <span>New compose</span>
            </div>
            <div className="keyboard-hint">
              <kbd>I</kbd>
              <span>Open inbox</span>
            </div>
          </div>

          <div className="sidebar-cta">
            <Button href="/compose" icon="send" variant="secondary">
              Launch a draft
            </Button>
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="mobile-topbar">
          <div className="mobile-brand">
            <div className="brand-mark brand-mark-small">
              <Icon name="spark" className="icon-small" />
            </div>
            <div>
              <p className="brand-title">EAOS</p>
              <p className="brand-subtitle">
                {NAV_ITEMS.find((item) => item.to === location.pathname)?.label || "Workspace"}
              </p>
            </div>
          </div>
          <IconButton
            className="mobile-menu-trigger"
            icon="menu"
            label="Toggle navigation"
            onClick={() => setMobileMenuOpen((current) => !current)}
          />
        </header>

        <main className="page-frame">{children}</main>

        <nav className="mobile-dock">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              className={({ isActive }) =>
                `dock-link ${isActive ? "dock-link-active" : ""}`.trim()
              }
              end={item.to === "/"}
              to={item.to}
            >
              <Icon className="icon-small" name={item.icon} />
              <span>{item.short}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
