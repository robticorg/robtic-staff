export const emojis = {
  success: "<:success:1578767512815018176>",
  error: "<:close:1578767001369976852>",
  warning: "<:warning:1578767567235973290>",
  info: "<:shieldinfo:1578767479805706363>",
  loading: "⏳",

  lock: "<:padlock:1578767288985854104>",
  locked: "<:shieldlock:1578767483379257424>",

  report: "<:shieldwarning:1578767493726605313>",
  staff: "<:shield:1578767477834518588>",
  user: "<:user:1578767530615636030>",
  transfer: "<:replay:1578767304504647700>",

  attachment: "<:attachment:1578766990959710368>",
  inbound: "<:message:1578767267347439667>",
  note: "<:editdocument:1578767031782613184>",
  system: "<:setting:1578767326541520896>",
} as const;

export const customEmojis = {
  attention: "<:Attention:1486103485756870726>",
} as const;

export type EmojiName = keyof typeof emojis;
export type Emojis = typeof emojis;
export type CustomEmojiName = keyof typeof customEmojis;

export function withEmoji(name: EmojiName, text: string): string {
  return `${emojis[name]} ${text}`;
}
