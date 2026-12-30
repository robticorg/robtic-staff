import type { MessageCommand, SlashCommand } from "./command.ts";
import { commands } from "../commands/index.ts";
import { messageCommands } from "../commands/message/index.ts";

export const commandMap: Map<string, SlashCommand> = new Map(
  commands.map((command) => [command.data.name, command]),
);

export const messageCommandMap: Map<string, MessageCommand> = new Map(
  messageCommands.map((command) => [command.data.name, command]),
);

export { commands };
