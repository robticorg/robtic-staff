export {
  isSnowflake,
  extractUserIds,
  extractRoleIds,
  firstUserTarget,
  parseCount,
} from "../../../libs/validation/index.ts";

export interface ParsedPrefix {
  commandName: string;
  args: string[];
  rest: string;
}

export function parsePrefixMessage(content: string, prefix: string): ParsedPrefix | null {
  if (!content.startsWith(prefix)) return null;
  return parseBareMessage(content.slice(prefix.length));
}

export function parseBareMessage(content: string): ParsedPrefix | null {
  const trimmed = content.trimStart();
  if (trimmed.length === 0) return null;

  const match = trimmed.match(/^(\S+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;

  const commandName = match[1]!.toLowerCase();
  const rest = (match[2] ?? "").trim();
  const args = rest.length > 0 ? rest.split(/\s+/) : [];
  return { commandName, args, rest };
}

/** The text after a leading mention of the bot, or null when the message doesn't start with one. */
export function textAfterMention(content: string, botId: string): string | null {
  const match = /^\s*<@!?(\d{17,20})>/.exec(content);
  return match?.[1] === botId ? content.slice(match[0].length).trim() : null;
}

/** `@Bot warn @user spam`. The server's old prefix after the mention (`@Bot !warn`) still works. */
export function parseMentionMessage(content: string, botId: string, prefix: string): ParsedPrefix | null {
  const text = textAfterMention(content, botId);
  if (text === null) return null;
  return parsePrefixMessage(text, prefix) ?? (text === prefix ? null : parseBareMessage(text));
}

/** The users a command mentions, without the bot it was sent to (its mention starts every command). */
export function mentionedMembers<T extends { id: string }>(users: Iterable<T>, botId: string): T[] {
  return [...users].filter((user) => user.id !== botId);
}
