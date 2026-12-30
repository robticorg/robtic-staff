import { commands } from "../commands/index.ts";
import { messageCommands } from "../commands/message/index.ts";

/** Everything registered with Discord: slash commands and message commands (right-click a message → Apps). */
export function applicationCommandBodies(): unknown[] {
  return [...commands, ...messageCommands].map((command) => command.data.toJSON());
}
