import { DEFAULT_ANKI_CONNECT_URL, DEFAULT_SYNC_DELAY_MS } from "./constants";

export interface FileDeckMapping {
	id: string;
	filePath: string;
	deckName: string;
	enabled: boolean;
}

export interface PluginSettings {
	ankiConnectUrl: string;
	syncDelayMs: number;
	deleteMissingNotes: boolean;
	mappings: FileDeckMapping[];
}

export const DEFAULT_SETTINGS: PluginSettings = {
	ankiConnectUrl: DEFAULT_ANKI_CONNECT_URL,
	syncDelayMs: DEFAULT_SYNC_DELAY_MS,
	deleteMissingNotes: true,
	mappings: [],
};

export function createMapping(partial?: Partial<FileDeckMapping>): FileDeckMapping {
	return {
		id: partial?.id ?? createId(),
		filePath: partial?.filePath?.trim() ?? "",
		deckName: partial?.deckName?.trim() ?? "",
		enabled: partial?.enabled ?? true,
	};
}

export function normalizeSettings(settings?: Partial<PluginSettings> | null): PluginSettings {
	return {
		ankiConnectUrl: settings?.ankiConnectUrl?.trim() || DEFAULT_ANKI_CONNECT_URL,
		syncDelayMs: clampDelay(settings?.syncDelayMs),
		deleteMissingNotes: settings?.deleteMissingNotes ?? true,
		mappings: Array.isArray(settings?.mappings)
			? settings.mappings.map((mapping) => createMapping(mapping))
			: [],
	};
}

function clampDelay(value: number | undefined): number {
	if (typeof value !== "number" || Number.isNaN(value)) {
		return DEFAULT_SYNC_DELAY_MS;
	}

	return Math.max(0, Math.round(value));
}

function createId(): string {
	return `mapping-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
