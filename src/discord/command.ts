import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  MessageContextMenuCommandInteraction,
  PermissionResolvable,
} from "discord.js";

export interface SlashCommand {
  data: { name: string; toJSON: () => unknown };

  requiredPermissions?: PermissionResolvable;

  guildOnly?: boolean;
  execute: (interaction: ChatInputCommandInteraction) => Promise<void>;

  autocomplete?: (interaction: AutocompleteInteraction) => Promise<void>;
}

/** A command used on a message (right-click → Apps). Returns the private answer; throws an AppError to refuse. */
export interface MessageCommand {
  data: { name: string; toJSON: () => unknown };
  execute: (interaction: MessageContextMenuCommandInteraction<"cached">) => Promise<string>;
}

export function defineCommand(command: SlashCommand): SlashCommand {
  return command;
}
