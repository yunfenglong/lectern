import { AsyncLocalStorage } from "node:async_hooks";
import type { FileStore } from "./store.ts";

/** Request-scoped file store for the MCP tool call currently running. */
export const fileScope = new AsyncLocalStorage<{ store?: FileStore }>();
export const currentFileStore = () => fileScope.getStore()?.store;
