import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import App from "./App";

// Light stand-ins for the pages: this test is about routing and the lazy-loaded route.
vi.mock("./pages/PatientListPage", () => ({ PatientListPage: () => createElement("p", null, "list page") }));
vi.mock("./pages/PatientDetailPage", () => ({ PatientDetailPage: () => createElement("p", null, "detail page") }));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("App routes", () => {
  it("shows the patient list at /", () => {
    renderAt("/");
    expect(screen.getByText("list page")).toBeInTheDocument();
  });

  it("loads the lazily imported patient page", async () => {
    renderAt("/patients/syn-001");
    expect(await screen.findByText("detail page")).toBeInTheDocument();
    expect(screen.queryByText("list page")).not.toBeInTheDocument();
  });

  it("shows a way back for an unknown path", () => {
    renderAt("/nope");
    expect(screen.getByRole("link", { name: "Back to the patient list" })).toHaveAttribute("href", "/");
  });
});
