import { describe, expect, it } from "bun:test";
import { mentionedMembers, parseMentionMessage, textAfterMention } from "../_shared/parse.ts";

const BOT = "294882584201003009";
const USER = "111111111111111111";

describe("textAfterMention", () => {
  it("returns what follows a leading mention of the bot", () => {
    expect(textAfterMention(`<@${BOT}> warn <@${USER}> spam`, BOT)).toBe(`warn <@${USER}> spam`);
    expect(textAfterMention(`  <@!${BOT}>warn`, BOT)).toBe("warn");
  });

  it("ignores messages that don't start by mentioning the bot", () => {
    expect(textAfterMention("!warn someone", BOT)).toBeNull();
    expect(textAfterMention(`<@${USER}> warn`, BOT)).toBeNull();
    expect(textAfterMention(`thanks <@${BOT}> warn`, BOT)).toBeNull();
    expect(textAfterMention("", BOT)).toBeNull();
  });
});

describe("parseMentionMessage", () => {
  it("reads the command and its arguments without the bot's mention", () => {
    expect(parseMentionMessage(`<@${BOT}> Warn <@${USER}> spam`, BOT, "!")).toEqual({
      commandName: "warn",
      args: [`<@${USER}>`, "spam"],
      rest: `<@${USER}> spam`,
    });
  });

  it("also accepts the old prefix after the mention", () => {
    expect(parseMentionMessage(`<@${BOT}> !تحذير x`, BOT, "!")?.commandName).toBe("تحذير");
  });

  it("is null for a bare mention, or without the mention", () => {
    expect(parseMentionMessage(`<@${BOT}>`, BOT, "!")).toBeNull();
    expect(parseMentionMessage(`<@${BOT}> !`, BOT, "!")).toBeNull();
    expect(parseMentionMessage("!warn x", BOT, "!")).toBeNull();
    expect(parseMentionMessage("warn x", BOT, "!")).toBeNull();
  });
});

describe("mentionedMembers", () => {
  it("leaves out the bot, so a command's target is never the bot it was sent to", () => {
    expect(mentionedMembers([{ id: BOT }, { id: USER }], BOT)).toEqual([{ id: USER }]);
  });
});
