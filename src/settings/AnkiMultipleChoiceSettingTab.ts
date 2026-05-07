import { App, PluginSettingTab } from "obsidian";
import { mount, unmount } from "svelte";
import type AnkiMultipleChoiceSyncPlugin from "../main";
import type { PluginSettings } from "../settings";
import SettingsPanel from "./SettingsPanel.svelte";

export class AnkiMultipleChoiceSettingTab extends PluginSettingTab {
	private component: Record<string, unknown> | null = null;

	constructor(app: App, private readonly plugin: AnkiMultipleChoiceSyncPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass("anki-mcq-settings");

		this.component = mount(SettingsPanel, {
			target: containerEl,
			props: {
				initialSettings: this.plugin.settings,
				markdownFiles: this.plugin.getMarkdownFilePaths(),
				loadDeckNames: () => this.plugin.loadDeckNames(),
				saveSettings: async (settings: PluginSettings) => {
					await this.plugin.replaceSettings(settings);
				},
				syncFile: async (filePath: string) => this.plugin.syncFromSettings(filePath),
			},
		});
	}

	hide(): void {
		if (this.component) {
			void unmount(this.component);
			this.component = null;
		}
	}
}
