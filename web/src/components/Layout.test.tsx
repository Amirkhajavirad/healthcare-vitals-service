import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DATA_NOTICE, Layout } from "./Layout";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Layout>
        <p>content</p>
      </Layout>
    </MemoryRouter>,
  );
}

describe("Layout", () => {
  it("shows the synthetic-data notice in the top bar and in the footer", () => {
    renderAt("/");
    expect(DATA_NOTICE).toBe("Synthetic data only, not a medical device, not clinically validated");
    const header = screen.getByRole("banner");
    const footer = screen.getByRole("contentinfo");
    expect(within(header).getByText(DATA_NOTICE)).toBeInTheDocument();
    expect(within(footer).getByText(new RegExp(DATA_NOTICE))).toBeInTheDocument();
  });

  it("has a skip link to the main content", () => {
    renderAt("/");
    expect(screen.getByRole("link", { name: /skip to main content/i })).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it("shows the page title as the only h1 and in the document title", () => {
    renderAt("/patients/syn-004");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Patient syn-004");
    expect(document.title).toMatch(/^Patient syn-004/);
  });

  it("marks the current navigation link and offers a theme toggle", () => {
    renderAt("/");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: /patients/i })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: /switch to (light|dark) theme/i })).toBeInTheDocument();
  });

  it("has the live toggle in the top bar, paused by default", () => {
    renderAt("/");
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("button", { name: "Live updates" })).toHaveAttribute("aria-pressed", "false");
    expect(within(header).getByRole("status")).toHaveTextContent("Paused");
  });
});
