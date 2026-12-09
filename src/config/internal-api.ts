import { rawEnv } from "./env.ts";

export interface InternalApiConfig {
  host: string;
  port: number;
}

export const internalApiConfig: InternalApiConfig = {
  host: rawEnv.internalApiHost,
  port: rawEnv.internalApiPort,
};
