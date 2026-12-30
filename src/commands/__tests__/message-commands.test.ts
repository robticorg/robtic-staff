import { describe, expect, it } from "bun:test";
import { ApplicationCommandType } from "discord.js";
import { messageCommands } from "../message/index.ts";
import { applicationCommandBodies } from "../../discord/command-bodies.ts";

describe("message commands (right-click a message → Apps)", () => {
  it("are registered beside the slash commands, with an Arabic name", () => {
    const bodies = applicationCommandBodies() as { type?: number; name: string; name_localizations?: { ar?: string } }[];
    const message = bodies.filter((b) => b.type === ApplicationCommandType.Message);
    expect(message.map((b) => b.name)).toEqual(["Register giveaway", "Post giveaway winners"]);
    for (const body of message) expect(body.name_localizations?.ar).toMatch(/[\u0600-\u06FF]/);
    expect(bodies.some((b) => b.name === "scan")).toBe(true);
  });

  it("stay within Discord's limits: 32 characters, 5 per bot", () => {
    expect(messageCommands.length).toBeLessThanOrEqual(5);
    for (const command of messageCommands) expect(command.data.name.length).toBeLessThanOrEqual(32);
  });
});
