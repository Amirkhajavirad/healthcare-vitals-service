import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="site-header">
        <div className="container header-row">
          <Link to="/" className="brand">
            Healthcare Vitals Dashboard
          </Link>
          <p className="banner">Synthetic data only · Not a medical device</p>
        </div>
      </header>
      <main id="main" className="container" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-footer">
        <div className="container">
          <p>
            <strong>Synthetic data only.</strong> No real patient data is used anywhere in this
            project. <strong>Not a medical device:</strong> the risk score is a simplified early
            warning score inspired by NEWS2 and is not clinically validated.
          </p>
        </div>
      </footer>
    </>
  );
}
