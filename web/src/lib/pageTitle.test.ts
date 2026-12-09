import { pageTitle } from "./pageTitle";

describe("pageTitle", () => {
  it.each([
    ["/", "Patients"],
    ["/patients/syn-004", "Patient syn-004"],
    ["/patients/syn%20x/", "Patient syn x"],
    ["/patients/%E0%A4%A", "Patient %E0%A4%A"],
    ["/nope", "Page not found"],
  ])("%s -> %s", (path, title) => {
    expect(pageTitle(path)).toBe(title);
  });
});
