import { createServerFn } from "@tanstack/react-start";

import type { WisprClientToken } from "./token.server.ts";
import { mintWisprClientToken } from "./token.server.ts";

/** Short-lived Wispr client token for the browser's WebSocket. The org key stays on the server. */
export const getWisprClientToken = createServerFn({ method: "POST" }).handler(
  async (): Promise<WisprClientToken> => mintWisprClientToken(),
);
