import { definePrefixCommand } from "../../../discord/prefix-command.ts";
import { giveawayMessages } from "../../../data/giveaways/messages.ts";
import { hasAdminAccess } from "../../../modules/access/index.ts";
import { PrefixAbort } from "../_shared/guards.ts";

const M = giveawayMessages.giveaway;

/** Only points to the message command: a link isn't enough, Discord hides another bot's message (message/giveaway.ts). */
export default definePrefixCommand({
  name: "giveaway",
  category: "staff",
  async execute(ctx) {
    throw new PrefixAbort(hasAdminAccess(ctx.member) ? M.usage : M.adminOnly);
  },
});
