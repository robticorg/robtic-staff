import { GatewayIntentBits } from "discord.js";

/**
 * No Message Content: Discord still sends the text of messages that mention the bot (every text command starts with
 * its mention) and of a message someone uses one of its Apps commands on. That is all the bot reads.
 */
export const gatewayIntents = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.DirectMessages,
  GatewayIntentBits.GuildMembers,
] as const;
