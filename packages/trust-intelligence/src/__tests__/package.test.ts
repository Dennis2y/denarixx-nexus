import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "../index.js";

describe("@denarixx/trust-intelligence package boundary", () => {
  it("exposes a stable package identifier", () => {
    expect(PACKAGE_NAME).toBe("@denarixx/trust-intelligence");
  });
});
