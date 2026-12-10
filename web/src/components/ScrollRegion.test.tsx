import { render, screen } from "@testing-library/react";
import { ScrollRegion } from "./ScrollRegion";

// jsdom has no layout: fake the widths and a ResizeObserver that reports once on observe.
function fakeLayout(scrollWidth: number, clientWidth: number) {
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scrollWidth);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(clientWidth);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: () => void) {}
      observe() {
        this.callback();
      }
      disconnect() {}
    },
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const renderRegion = () =>
  render(
    <ScrollRegion label="Example table">
      <table>
        <tbody>
          <tr>
            <td>cell</td>
          </tr>
        </tbody>
      </table>
    </ScrollRegion>,
  );

describe("ScrollRegion", () => {
  it("when the table overflows: focusable, described by a visible scroll hint, with the edge-shadow class", () => {
    fakeLayout(600, 350);
    renderRegion();
    const region = screen.getByRole("region", { name: "Example table" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region).toHaveClass("table-wrap", "scrolls-x");
    expect(region).toHaveAccessibleDescription("Scroll sideways to see all columns");
  });

  it("when the table fits: a named region, but no tab stop and no hint", () => {
    fakeLayout(350, 350);
    renderRegion();
    const region = screen.getByRole("region", { name: "Example table" });
    expect(region).not.toHaveAttribute("tabindex");
    expect(region).not.toHaveClass("scrolls-x");
    expect(screen.queryByText(/Scroll sideways/)).not.toBeInTheDocument();
  });
});
