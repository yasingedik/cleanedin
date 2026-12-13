export type Dispose = () => void;
export type StorageValues = Record<string, unknown>;
export type StorageChanges = Record<string, { oldValue?: unknown; newValue?: unknown }>;

export interface StorageArea {
  get(keys: string[]): Promise<StorageValues>;
  set(values: StorageValues): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export interface ExtensionStorage {
  readonly local: StorageArea;
  readonly sync?: StorageArea;
  subscribe(listener: (changes: StorageChanges, area: 'local' | 'sync') => void): Dispose;
}

// Legacy UI preferences use the current document's origin, never extension settings.
export interface PageStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

// Payload validation belongs to the consumer. Only claim messages we handle.
export type MessageSender = { id?: string; url?: string };
export type MessageHandler = (
  message: unknown,
  sender: MessageSender
) => Promise<unknown> | undefined;

export interface Messaging {
  send(message: unknown): Promise<unknown>;
  listen(handler: MessageHandler): Dispose;
}

export interface ExtensionPlatform {
  readonly storage: ExtensionStorage;
  readonly messaging: Messaging;
  isExtensionPage(sender: MessageSender, path: string): boolean;
  assetUrl(path: string): string;
  onInstalled(listener: () => void): Dispose;
}
