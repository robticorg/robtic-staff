import { afterAll, describe, expect, it } from "bun:test";
import type { Message } from "discord.js";
import mongoose from "mongoose";
import { config } from "../../../config/index.ts";
import { runFastAccess } from "../../../modules/fast-access/index.ts";
import { runPrefixCommand } from "../runner.ts";

const BOT = "294882584201003009";
let hasDb = false;
try {
  await mongoose.connect(config.mongoUri, { dbName: `${config.mongoDbName}_test`, serverSelectionTimeoutMS: 1500 });
  hasDb = true;
} catch {
  hasDb = false;
}

function send(content: string, admin = true) {
  const replies: string[] = [];
  const member = { id: "111111111111111111", permissions: { has: () => admin } };
  const message = {
    content,
    author: { id: member.id, bot: false },
    member,
    client: { user: { id: BOT, username: "Robtic Staff" } },
    guild: { id: "runner-itest-guild", channels: { fetch: async () => null } },
    channel: { id: "c1" },
    channelId: "c1",
    url: "https://discord.com/x",
    mentions: { users: new Map([[BOT, { id: BOT }]]), roles: new Map() },
    inGuild: () => true,
    reply: async (p: { content?: string } | string) => { replies.push(typeof p === "string" ? p : (p.content ?? "")); },
  } as unknown as Message;
  return { message, replies };
}

describe.skipIf(!hasDb)("text commands by mention (MongoDB)", () => {
  afterAll(() => mongoose.disconnect());

  it("runs a command that starts by mentioning the bot, in English and Arabic", async () => {
    for (const text of [`<@${BOT}> giveaway`, `<@${BOT}> سحب`, `<@${BOT}> !giveaway`]) {
      const { message, replies } = send(text);
      expect(await runPrefixCommand(message)).toBe(true);
      expect(replies.join()).toContain("تسجيل القيف أواي");
    }
  });

  it("still refuses members without permission", async () => {
    const { message, replies } = send(`<@${BOT}> giveaway`, false);
    await runPrefixCommand(message);
    expect(replies.join()).toContain("للأدمن بس");
  });

  it("ignores messages that don't mention the bot, and hidden (empty) ones", async () => {
    for (const text of ["!giveaway", "warn someone", ""]) {
      const { message, replies } = send(text);
      expect(await runPrefixCommand(message)).toBe(false);
      expect(await runFastAccess(message)).toBe(false);
      expect(replies).toEqual([]);
    }
  });

  it("takes a macro after the mention, and leaves commands to the command runner", async () => {
    expect(await runFastAccess(send(`<@${BOT}> $hello`).message)).toBe(true);
    expect(await runFastAccess(send(`<@${BOT}> warn`).message)).toBe(false);
  });
});
