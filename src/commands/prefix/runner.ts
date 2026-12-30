import { staffPolicyService } from "../../modules/configuration/services/staff-policy.service.ts";
import type { GuildTextBasedChannel, Message } from "discord.js";
import { config } from "../../config/index.ts";
import type { PrefixCommand, PrefixContext } from "../../discord/prefix-command.ts";
import { AppError } from "../../libs/errors/index.ts";
import { safeMessageReply } from "../../libs/discord/index.ts";
import { logger } from "../../libs/logger/index.ts";
import { prefixMessages } from "../../data/messages/prefix.ts";
import { prefixCommandAliases } from "../../data/commands/prefix-aliases.ts";
import { prefixCommands } from "./index.ts";
import { PrefixAbort } from "./_shared/guards.ts";
import { extractUserIds, mentionedMembers, parseMentionMessage, textAfterMention } from "./_shared/parse.ts";
import {
  CommandLogOutcome,
  commandLogService,
  prefixLogSlot,
} from "../../modules/command-log/index.ts";

const log = logger.child("prefix");

const commandMap = new Map<string, PrefixCommand>();
for (const command of prefixCommands) {
  commandMap.set(command.name, command);
  for (const alias of command.aliases ?? []) commandMap.set(alias, command);
}
for (const [name, aliases] of Object.entries(prefixCommandAliases)) {
  const command = commandMap.get(name);
  if (!command) continue;
  for (const alias of aliases) commandMap.set(alias, command);
}

export function prefixCommandNames(): string[] {
  return [...new Set(prefixCommands.map((c: PrefixCommand) => c.name))];
}

export async function runPrefixCommand(message: Message): Promise<boolean> {
  if (message.author.bot || !message.inGuild()) return false;

  // Every command starts by mentioning the bot: Discord hides the text of any other message.
  const bot = message.client.user;
  const text = textAfterMention(message.content, bot.id);
  if (text === null) return false;

  const prefix = (await staffPolicyService.get(message.guild.id)).prefix || config.prefix;
  const parsed = parseMentionMessage(message.content, bot.id, prefix);
  const command = parsed && commandMap.get(parsed.commandName);
  if (!parsed || !command) return true;

  const member =
    message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
  if (!member) {
    await safeMessageReply(message, prefixMessages.common.guildOnly);
    return true;
  }

  const ctx: PrefixContext = {
    message: message as Message<true>,
    guild: message.guild,
    member,
    channel: message.channel as GuildTextBasedChannel,
    commandName: parsed.commandName,
    args: parsed.args,
    rest: parsed.rest,
    mentionedUsers: mentionedMembers(message.mentions.users.values(), bot.id),
    mentionedRoles: [...message.mentions.roles.values()],
    reply: (content: string) =>
      message.reply({ content, allowedMentions: { repliedUser: false, parse: [] } }),
    replyWith: (options) =>
      message.reply({
        ...options,
        allowedMentions: { repliedUser: false, ...(options.allowedMentions ?? { parse: [] }) },
      }),
  };

  let outcome: CommandLogOutcome = CommandLogOutcome.SUCCESS;
  let detail: string | null = null;
  try {
    await command.execute(ctx);
  } catch (err) {
    if (err instanceof PrefixAbort) {
      // An empty abort means "not applicable here" (!warn outside warn rooms) — no reply and no command-log entry.
      if (!err.message) return true;
      outcome = CommandLogOutcome.DENIED;
      detail = err.message;
      await safeMessageReply(message, err.message);
    } else if (err instanceof AppError) {
      outcome = CommandLogOutcome.DENIED;
      detail = err.userMessage;
      await safeMessageReply(message, err.userMessage);
    } else {
      outcome = CommandLogOutcome.ERROR;
      detail = err instanceof Error ? err.message : String(err);
      log.error(`${parsed.commandName} failed`, err);
      await safeMessageReply(message, prefixMessages.common.genericError);
    }
  }


  void commandLogService.record(message.guild, {
    slot: prefixLogSlot(command.name, command.category),
    invocation: `@${bot.username} ${text}`,
    actorId: member.id,
    channelId: message.channelId,
    targetIds: [...ctx.mentionedUsers.map((u) => u.id), ...extractUserIds(ctx.args)],
    outcome,
    detail,
    url: message.url,
  });
  return true;
}
