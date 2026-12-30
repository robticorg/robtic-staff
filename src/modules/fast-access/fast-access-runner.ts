import { staffPolicyService } from "../configuration/services/staff-policy.service.ts";
import type { GuildMember, Message } from "discord.js";
import { config } from "../../config/index.ts";
import { textAfterMention } from "../../commands/prefix/_shared/parse.ts";
import { logger } from "../../shared/utils/logger.ts";
import {
  fastAccessService,
  tryNormaliseFastAccessCommand,
} from "../configuration/services/fast-access.service.ts";
import { FastAccessContext } from "../configuration/types/enums.ts";
import { staffPermissionService } from "../staff/services/staff-permissions.service.ts";
import { detectFastAccessContext, type DetectedContext } from "./context-detect.ts";

const log = logger.child("fast-access");

export interface ExecuteFastAccessInput {
  guildId: string;
  channelId: string;
  member: GuildMember;
  command: string;
  sourceMessageId: string;
  args?: string;
  replyToMessageId?: string | null;
}

export type ExecuteOutcome =
  | { delivered: true; context: FastAccessContext }
  | { delivered: false; reason: "UNKNOWN" | "DISABLED" | "NOT_STAFF" | "WRONG_CONTEXT" | "NO_PERMISSION" };

class FastAccessRunner {
  async execute(input: ExecuteFastAccessInput): Promise<ExecuteOutcome> {
    const name = tryNormaliseFastAccessCommand(input.command);
    if (!name) return { delivered: false, reason: "UNKNOWN" };

    const entry = await fastAccessService.getByCommand(input.guildId, name);
    if (!entry) return { delivered: false, reason: "UNKNOWN" };
    if (!entry.enabled) return { delivered: false, reason: "DISABLED" };

    const detected = await detectFastAccessContext(input.channelId, input.guildId);
    const isPublic = entry.contextType === FastAccessContext.PUBLIC;
    if (!isFastAccessAllowedIn(entry.contextType, detected?.context ?? null)) {
      return { delivered: false, reason: "WRONG_CONTEXT" };
    }

    const denied = detected
      ? await this.authorize(input.member, detected)
      : (await staffPermissionService.canActAsStaff(input.member))
        ? null
        : "NOT_STAFF";
    if (denied) return { delivered: false, reason: denied };

    const channel = await input.member.guild.channels.fetch(input.channelId).catch(() => null);
    if (!channel) return { delivered: false, reason: "WRONG_CONTEXT" };

    const content = fillFastAccessArgs(entry.message, input.args ?? "");
    const reply = input.replyToMessageId
      ? { messageReference: { messageId: input.replyToMessageId, failIfNotExists: false } }
      : {};

    if (!detected) {
      if (!("send" in channel)) return { delivered: false, reason: "WRONG_CONTEXT" };
      await channel
        .send({ content, allowedMentions: { parse: [] }, ...reply })
        .catch((err) => log.warn("fast-access public send failed", err));
      return { delivered: true, context: FastAccessContext.PUBLIC };
    }

    // A special context: posted where it was used.
    if ("send" in channel) {
      await channel
        .send({ content, allowedMentions: { parse: [] }, ...reply })
        .catch((err) => log.warn("fast-access support send failed", err));
    }
    return { delivered: true, context: isPublic ? FastAccessContext.PUBLIC : detected.context };
  }

  private async authorize(
    member: GuildMember,
    detected: DetectedContext,
  ): Promise<"NOT_STAFF" | "NO_PERMISSION" | null> {
    return (await staffPermissionService.canActAsStaff(member)) ? null : "NOT_STAFF";
  }
}

const ARGS_PLACEHOLDER = /\[args\]/gi;
const MAX_CONTENT_LENGTH = 2000;

export function fillFastAccessArgs(template: string, args: string): string {
  const filled = template.replace(ARGS_PLACEHOLDER, () => args.trim()).trim();
  return filled.length > MAX_CONTENT_LENGTH ? filled.slice(0, MAX_CONTENT_LENGTH) : filled;
}

export function fastAccessArgs(content: string, prefix: string, token: string): string {
  return content.slice(prefix.length).trimStart().slice(token.length).trim();
}

/**
 * Whether a macro may be used here. Its context only mattered inside tickets, which moved to Robtic Tickets, so a
 * macro saved for tickets or applications now works anywhere too instead of silently never firing.
 */
export function isFastAccessAllowedIn(
  macroContext: FastAccessContext,
  channelContext: FastAccessContext | null,
): boolean {
  if (macroContext === FastAccessContext.PUBLIC || channelContext === null) return true;
  return channelContext === macroContext;
}

export const fastAccessRunner = new FastAccessRunner();

export async function runFastAccess(message: Message): Promise<boolean> {
  if (message.author.bot || !message.inGuild()) return false;

  // `@Bot $macro`: without the mention Discord hides the message's text.
  const text = textAfterMention(message.content, message.client.user.id);
  if (text === null) return false;

  // This server's Fast Access prefix (dashboard → General), else the bot-wide one.
  const prefix = staffPolicyService.peek(message.guild.id).fastAccessPrefix || config.fastAccessPrefix;
  if (!text.startsWith(prefix)) return false;

  const token = text.slice(prefix.length).trimStart().split(/\s+/, 1)[0];
  if (!token) return true;

  const member =
    message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
  if (!member) return true;

  const replyToMessageId = message.reference?.messageId ?? null;
  let args = fastAccessArgs(text, prefix, token);
  if (!args && replyToMessageId) {
    const replied = await message.channel.messages.fetch(replyToMessageId).catch(() => null);
    args = replied?.content ?? "";
  }

  try {
    await fastAccessRunner.execute({
      guildId: message.guild.id,
      channelId: message.channel.id,
      member,
      command: token,
      sourceMessageId: message.id,
      args,
      replyToMessageId,
    });
  } catch (err) {
    log.error("fast-access execution failed", err);
  }
  return true;
}
