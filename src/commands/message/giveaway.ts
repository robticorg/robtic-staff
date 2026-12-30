import {
  ApplicationCommandType,
  ContextMenuCommandBuilder,
  InteractionContextType,
  PermissionFlagsBits,
} from "discord.js";
import { giveawayMessages } from "../../data/giveaways/messages.ts";
import type { MessageCommand } from "../../discord/command.ts";
import { hasAdminAccess } from "../../modules/access/index.ts";
import { GiveawayError, giveawayService } from "../../modules/giveaways/index.ts";

const M = giveawayMessages.giveaway;

// discord.js doesn't know the `ar` locale yet, so it is added to the JSON (as register-commands.ts does for texts).
const builder = (name: string, arabic: string) => {
  const command = new ContextMenuCommandBuilder()
    .setName(name)
    .setType(ApplicationCommandType.Message)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setContexts(InteractionContextType.Guild);
  return { name, toJSON: () => ({ ...command.toJSON(), name_localizations: { ar: arabic } }) };
};

// Message commands, because a giveaway is another bot's message: Discord shows its text only when someone picks it.
export const registerGiveaway: MessageCommand = {
  data: builder("Register giveaway", "تسجيل القيف أواي"),
  async execute(interaction) {
    if (!hasAdminAccess(interaction.member)) throw new GiveawayError("GIVEAWAY_ADMIN_ONLY", M.adminOnly);
    const giveaway = await giveawayService.register({
      guildId: interaction.guildId,
      message: interaction.targetMessage,
      actorId: interaction.user.id,
    });
    return M.registered(giveaway.channelId, giveaway.endsAt, giveaway.botId);
  },
};

/** For a giveaway bot whose winner message doesn't ping the winners, so the bot couldn't post the result itself. */
export const postGiveawayWinners: MessageCommand = {
  data: builder("Post giveaway winners", "نشر فائزين القيف أواي"),
  async execute(interaction) {
    if (!hasAdminAccess(interaction.member)) throw new GiveawayError("GIVEAWAY_ADMIN_ONLY", M.adminOnly);
    const message = interaction.targetMessage;
    const posted = await giveawayService.handleBotMessage(message, message.createdAt);
    if (!posted) throw new GiveawayError("GIVEAWAY_NO_WINNERS", M.noWinners);
    return M.winnersPosted;
  },
};
