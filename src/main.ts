import { MarkdownView, Notice, Plugin, TFile } from "obsidian";
import { AnkiMultipleChoiceSettingTab } from "./settings/AnkiMultipleChoiceSettingTab";
import { DEFAULT_SETTINGS, type PluginSettings, normalizeSettings } from "./settings";
import { SyncService } from "./sync/syncService";
import type { SyncSummary } from "./types";

export default class AnkiMultipleChoiceSyncPlugin extends Plugin {
	settings: PluginSettings = DEFAULT_SETTINGS;

	private readonly pendingSyncTimers = new Map<string, number>();
	private readonly activeSyncPromises = new Map<string, Promise<SyncSummary>>();
	private readonly queuedSyncs = new Set<string>();
	private statusBarEl: HTMLElement | null = null;
	private syncService!: SyncService;

	async onload() {
		await this.loadSettings();

		this.syncService = new SyncService(this.app, () => this.settings);
		this.statusBarEl = this.addStatusBarItem();
		this.setStatus("Idle");

		this.addCommand({
			id: "sync-active-file",
			name: "Sync active file to Anki",
			checkCallback: (checking) => {
				const file = this.getActiveMarkdownFile();
				if (!file || !this.hasEnabledMapping(file.path)) {
					return false;
				}

				if (!checking) {
					void this.syncFileNow(file.path, true);
				}

				return true;
			},
		});

		this.addCommand({
			id: "sync-all-mapped-files",
			name: "Sync all mapped files to Anki",
			callback: () => void this.syncAllMappedFiles(true),
		});

		this.registerEvent(
			this.app.workspace.on("editor-change", (_, view) => {
				const file = view.file;
				if (!file) {
					return;
				}

				this.scheduleSync(file.path);
			}),
		);

		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (!(file instanceof TFile) || file.extension !== "md") {
					return;
				}

				this.scheduleSync(file.path);
			}),
		);

		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				if (!(file instanceof TFile) || file.extension !== "md") {
					return;
				}

				let changed = false;
				for (const mapping of this.settings.mappings) {
					if (mapping.filePath === oldPath) {
						mapping.filePath = file.path;
						changed = true;
					}
				}

				if (!changed) {
					return;
				}

				void this.saveSettings();
				this.scheduleSync(file.path);
			}),
		);

		this.addSettingTab(new AnkiMultipleChoiceSettingTab(this.app, this));
	}

	onunload() {
		for (const timerId of this.pendingSyncTimers.values()) {
			window.clearTimeout(timerId);
		}

		this.pendingSyncTimers.clear();
		this.activeSyncPromises.clear();
		this.queuedSyncs.clear();
	}

	getMarkdownFilePaths(): string[] {
		return this.app.vault
			.getMarkdownFiles()
			.map((file) => file.path)
			.sort((left, right) => left.localeCompare(right));
	}

	async loadDeckNames(): Promise<string[]> {
		return this.syncService.getDeckNames();
	}

	async replaceSettings(nextSettings: PluginSettings): Promise<void> {
		this.settings = normalizeSettings(nextSettings);
		await this.saveSettings();
	}

	async syncFromSettings(filePath: string): Promise<string> {
		const summary = await this.syncFileNow(filePath, true);
		return this.formatSyncMessage(summary);
	}

	private async loadSettings() {
		const persisted = (await this.loadData()) as Partial<PluginSettings> | null;
		this.settings = normalizeSettings(persisted);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	private getActiveMarkdownFile(): TFile | null {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		return view?.file ?? null;
	}

	private hasEnabledMapping(filePath: string): boolean {
		return this.settings.mappings.some(
			(mapping) => mapping.enabled && mapping.filePath === filePath && mapping.deckName.length > 0,
		);
	}

	private scheduleSync(filePath: string, delayMs = this.settings.syncDelayMs) {
		if (!this.hasEnabledMapping(filePath)) {
			return;
		}

		const pendingTimer = this.pendingSyncTimers.get(filePath);
		if (pendingTimer) {
			window.clearTimeout(pendingTimer);
		}

		const timerId = window.setTimeout(() => {
			this.pendingSyncTimers.delete(filePath);
			void this.syncFileNow(filePath, false);
		}, Math.max(0, delayMs));

		this.pendingSyncTimers.set(filePath, timerId);
		this.setStatus(`Queued ${filePath}`);
	}

	private async syncFileNow(filePath: string, showNotice: boolean): Promise<SyncSummary> {
		const activeSync = this.activeSyncPromises.get(filePath);
		if (activeSync) {
			this.queuedSyncs.add(filePath);
			this.setStatus(`Queued retry for ${filePath}`);
			return activeSync;
		}

		const syncPromise = this.performSync(filePath, showNotice);
		this.activeSyncPromises.set(filePath, syncPromise);

		try {
			return await syncPromise;
		} finally {
			this.activeSyncPromises.delete(filePath);

			if (this.queuedSyncs.delete(filePath)) {
				this.scheduleSync(filePath, 0);
			}
		}
	}

	private async performSync(filePath: string, showNotice: boolean): Promise<SyncSummary> {
		this.setStatus(`Syncing ${filePath}`);

		try {
			const summary = await this.syncService.syncFile(filePath);
			this.setStatus(this.formatSyncMessage(summary));

			if (showNotice) {
				new Notice(this.formatSyncMessage(summary), 5000);
			}

			if (summary.errors.length > 0) {
				new Notice(this.formatParseErrors(summary), 10000);
			}

			return summary;
		} catch (error) {
			const message = this.getErrorMessage(error);
			this.setStatus(`Sync failed for ${filePath}`);
			new Notice(`Anki sync failed for ${filePath}: ${message}`, 10000);
			throw error;
		}
	}

	private async syncAllMappedFiles(showNotice: boolean) {
		const filePaths = [...new Set(
			this.settings.mappings
				.filter((mapping) => mapping.enabled && mapping.deckName.length > 0 && mapping.filePath.length > 0)
				.map((mapping) => mapping.filePath),
		)];

		if (filePaths.length === 0) {
			new Notice("No enabled file mappings found.", 5000);
			return;
		}

		let syncedCount = 0;
		for (const filePath of filePaths) {
			try {
				await this.syncFileNow(filePath, false);
				syncedCount += 1;
			} catch {
				// Error notices are emitted per file.
			}
		}

		if (showNotice) {
			new Notice(`Finished syncing ${syncedCount}/${filePaths.length} mapped files.`, 5000);
		}
	}

	private formatSyncMessage(summary: SyncSummary): string {
		const skippedText = summary.skipped > 0 ? `, ${summary.skipped} skipped` : "";
		return `Synced ${summary.filePath}: ${summary.created} created, ${summary.updated} updated, ${summary.deleted} deleted${skippedText}.`;
	}

	private formatParseErrors(summary: SyncSummary): string {
		const details = summary.errors
			.slice(0, 3)
			.map((error) => `${error.questionNumber}: ${error.message}`)
			.join(" | ");
		const suffix = summary.errors.length > 3 ? " | ..." : "";
		return `Skipped ${summary.errors.length} malformed question${summary.errors.length === 1 ? "" : "s"} in ${summary.filePath}: ${details}${suffix}`;
	}

	private getErrorMessage(error: unknown): string {
		if (error instanceof Error) {
			return error.message;
		}

		return String(error);
	}

	private setStatus(text: string) {
		this.statusBarEl?.setText(`Anki MCQ: ${text}`);
	}
}
