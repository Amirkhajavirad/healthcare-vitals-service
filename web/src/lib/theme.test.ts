import { THEME_STORAGE_KEY, applyTheme, currentTheme, initialTheme, readStoredTheme, storeTheme } from "./theme";

function mockSystemPrefersLight(prefersLight: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({ matches: prefersLight && query.includes("light"), media: query })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("theme", () => {
  it("defaults to dark when nothing is saved and the system has no light preference", () => {
    mockSystemPrefersLight(false);
    expect(initialTheme()).toBe("dark");
  });

  it("follows a light system preference on first load", () => {
    mockSystemPrefersLight(true);
    expect(initialTheme()).toBe("light");
  });

  it("prefers the saved choice over the system preference", () => {
    mockSystemPrefersLight(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    expect(initialTheme()).toBe("dark");
  });

  it("ignores an unexpected saved value", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "purple");
    expect(readStoredTheme()).toBeNull();
  });

  it("works without matchMedia (falls back to dark)", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(initialTheme()).toBe("dark");
  });

  it("does not throw when storage is blocked", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, clear: () => {} });
    expect(readStoredTheme()).toBeNull();
    expect(() => storeTheme("light")).not.toThrow();
  });

  it("applies the theme to the html element", () => {
    applyTheme("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(currentTheme()).toBe("light");
  });
});
