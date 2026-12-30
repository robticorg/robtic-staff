import { describe, expect, it } from "bun:test";
import { parseBareMessage, parsePrefixMessage } from "../_shared/parse.ts";

describe("parseBareMessage", () => {
  it("parses a bare command with no prefix", () => {
    expect(parseBareMessage("warn @user being toxic")).toEqual({
      commandName: "warn",
      args: ["@user", "being", "toxic"],
      rest: "@user being toxic",
    });
  });

  it("lowercases the command word and trims", () => {
    expect(parseBareMessage("  Warn   x  ")).toEqual({
      commandName: "warn",
      args: ["x"],
      rest: "x",
    });
  });

  it("returns null for empty input", () => {
    expect(parseBareMessage("   ")).toBeNull();
  });

  it("parsePrefixMessage still requires the prefix and reuses the bare parser", () => {
    expect(parsePrefixMessage("!warn x", "!")).toEqual({
      commandName: "warn",
      args: ["x"],
      rest: "x",
    });
    expect(parsePrefixMessage("warn x", "!")).toBeNull();
  });
});
