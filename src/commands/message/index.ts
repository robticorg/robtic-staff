import type { MessageCommand } from "../../discord/command.ts";
import { postGiveawayWinners, registerGiveaway } from "./giveaway.ts";

export const messageCommands: MessageCommand[] = [registerGiveaway, postGiveawayWinners];
