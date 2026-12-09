import { useEffect, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { pageTitle } from "../lib/pageTitle";
import { LiveProvider, LiveToggle } from "./Live";
import { ThemeToggle } from "./ThemeToggle";

export const DATA_NOTICE = "Synthetic data only, not a medical device, not clinically validated";

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const title = pageTitle(pathname);

  useEffect(() => {
    document.title = `${title} · Healthcare Vitals (synthetic data)`;
  }, [title]);

  return (
    <LiveProvider>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <div className="app-shell">
        <aside className="sidebar" aria-label="Site">
          <NavLink to="/" className="brand">
            <span className="brand-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12h4l2-6 4 12 2-6h6" />
              </svg>
            </span>
            <span className="brand-text">
              <span className="brand-name">Healthcare Vitals</span>
              <span className="brand-sub">Synthetic demo dashboard</span>
            </span>
          </NavLink>
          <nav aria-label="Main">
            <ul className="nav-list">
              <li>
                <NavLink to="/" end className="nav-link">
                  <span aria-hidden="true">▤</span> Patients
                </NavLink>
              </li>
              <li>
                <a href="#about-data" className="nav-link">
                  <span aria-hidden="true">ⓘ</span> About the data
                </a>
              </li>
            </ul>
          </nav>
          <div className="sidebar-footer">
            <ThemeToggle />
          </div>
        </aside>

        <div className="content">
          <header className="topbar">
            <h1 className="page-title">{title}</h1>
            <div className="topbar-actions">
              <LiveToggle />
              <p className="notice-chip">
                <span aria-hidden="true">⚠</span> {DATA_NOTICE}
              </p>
            </div>
          </header>
          <main id="main" className="page" tabIndex={-1}>
            {children}
          </main>
          <footer className="site-footer" id="about-data">
            <p>
              <strong>{DATA_NOTICE}.</strong> No real patient data is used anywhere in this project. The
              risk score is a simplified early warning score inspired by NEWS2. Times are shown in UTC.
            </p>
          </footer>
        </div>
      </div>
    </LiveProvider>
  );
}
