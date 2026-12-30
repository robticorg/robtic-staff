import { describe, expect, it } from "bun:test";
import { GatewayIntentBits, IntentsBitField } from "discord.js";
import { gatewayIntents } from "../intents.ts";

describe("gateway intents", () => {
  it("connects without Message Content or Presence, which the bot doesn't use", () => {
    const intents = new IntentsBitField([...gatewayIntents]);
    expect(intents.has(GatewayIntentBits.MessageContent)).toBe(false);
    expect(intents.has(GatewayIntentBits.GuildPresences)).toBe(false);
    expect(intents.has(GatewayIntentBits.GuildMembers)).toBe(true);
    expect(intents.has(GatewayIntentBits.GuildMessages)).toBe(true);
  });
});
