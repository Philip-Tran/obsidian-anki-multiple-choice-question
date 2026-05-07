<script lang="ts">
	import { onMount } from "svelte";
	import { DEFAULT_ANKI_CONNECT_URL, DEFAULT_SYNC_DELAY_MS } from "../constants";
	import { createMapping, type FileDeckMapping, type PluginSettings } from "../settings";

	interface Props {
		initialSettings: PluginSettings;
		markdownFiles: string[];
		loadDeckNames: () => Promise<string[]>;
		saveSettings: (settings: PluginSettings) => Promise<void>;
		syncFile: (filePath: string) => Promise<string>;
	}

	let { initialSettings, markdownFiles, loadDeckNames, saveSettings, syncFile }: Props = $props();
	const initialSnapshot = (() => $state.snapshot(initialSettings))();

	let ankiConnectUrl = $state(initialSnapshot.ankiConnectUrl || DEFAULT_ANKI_CONNECT_URL);
	let syncDelaySeconds = $state(
		Math.max(0, Math.round((initialSnapshot.syncDelayMs || DEFAULT_SYNC_DELAY_MS) / 1000)),
	);
	let deleteMissingNotes = $state(initialSnapshot.deleteMissingNotes);
	let mappings = $state(initialSnapshot.mappings.map((mapping) => ({ ...mapping })));
	let deckNames = $state<string[]>([]);
	let isLoadingDecks = $state(false);
	let errorMessage = $state("");
	let statusMessage = $state("");

	onMount(() => {
		void refreshDecks();
	});

	function currentSettings(): PluginSettings {
		return {
			ankiConnectUrl: ankiConnectUrl.trim() || DEFAULT_ANKI_CONNECT_URL,
			syncDelayMs: Math.max(0, Math.round(syncDelaySeconds) * 1000),
			deleteMissingNotes,
			mappings: mappings.map((mapping) => ({
				...mapping,
				filePath: mapping.filePath.trim(),
				deckName: mapping.deckName.trim(),
			})),
		};
	}

	async function persist(successMessage?: string) {
		errorMessage = "";

		try {
			await saveSettings(currentSettings());
			if (successMessage) {
				statusMessage = successMessage;
			}
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : String(error);
		}
	}

	async function refreshDecks() {
		isLoadingDecks = true;
		errorMessage = "";

		try {
			deckNames = await loadDeckNames();
			statusMessage = `Loaded ${deckNames.length} deck${deckNames.length === 1 ? "" : "s"} from Anki.`;
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : String(error);
		} finally {
			isLoadingDecks = false;
		}
	}

	async function addMapping() {
		mappings = [...mappings, createMapping()];
		await persist("Added a new mapping row.");
	}

	async function removeMapping(mappingId: string) {
		mappings = mappings.filter((mapping) => mapping.id !== mappingId);
		await persist("Removed mapping row.");
	}

	async function updateMapping(mappingId: string, update: Partial<FileDeckMapping>) {
		mappings = mappings.map((mapping) => (
			mapping.id === mappingId ? { ...mapping, ...update } : mapping
		));
		await persist("Saved mapping changes.");
	}

	async function runManualSync(filePath: string) {
		errorMessage = "";

		try {
			statusMessage = await syncFile(filePath);
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : String(error);
		}
	}
</script>

<div class="anki-mcq-settings-panel">
	<section class="anki-mcq-settings-section">
		<h2>Connection</h2>
		<p class="anki-mcq-muted">
			The plugin talks to Anki through AnkiConnect. Keep Anki open and the add-on enabled.
		</p>

		<label class="anki-mcq-field">
			<span>AnkiConnect URL</span>
			<input
				type="text"
				bind:value={ankiConnectUrl}
				placeholder={DEFAULT_ANKI_CONNECT_URL}
				onchange={() => void persist("Saved AnkiConnect URL.")}
			/>
		</label>

		<div class="anki-mcq-inline-actions">
			<button class="mod-cta" type="button" onclick={() => void refreshDecks()} disabled={isLoadingDecks}>
				{isLoadingDecks ? "Loading decks..." : "Refresh decks"}
			</button>
			<span class="anki-mcq-muted">
				{deckNames.length > 0 ? `${deckNames.length} deck${deckNames.length === 1 ? "" : "s"} available.` : "No deck list loaded yet."}
			</span>
		</div>
	</section>

	<section class="anki-mcq-settings-section">
		<h2>Sync behavior</h2>

		<label class="anki-mcq-field anki-mcq-field--small">
			<span>Idle delay before syncing after edits (seconds)</span>
			<input
				type="number"
				min="0"
				step="1"
				bind:value={syncDelaySeconds}
				onchange={() => void persist("Saved sync delay.")}
			/>
		</label>

		<label class="anki-mcq-toggle">
			<input
				type="checkbox"
				bind:checked={deleteMissingNotes}
				onchange={() => void persist("Saved sync behavior.")}
			/>
			<span>Delete plugin-created notes when a mapped question is removed from the file.</span>
		</label>
	</section>

	<section class="anki-mcq-settings-section">
		<div class="anki-mcq-section-header">
			<div>
				<h2>File to deck mappings</h2>
				<p class="anki-mcq-muted">
					Each row links one markdown file to one Anki deck. The plugin syncs numbered multiple choice questions with two to four options from that file.
				</p>
			</div>
			<button class="mod-cta" type="button" onclick={() => void addMapping()}>
				Add mapping
			</button>
		</div>

		{#if mappings.length === 0}
			<p class="anki-mcq-empty">No mappings yet.</p>
		{:else}
			<div class="anki-mcq-mapping-list">
				{#each mappings as mapping (mapping.id)}
					<div class="anki-mcq-mapping-row">
						<label class="anki-mcq-field">
							<span>Obsidian file</span>
							<select
								bind:value={mapping.filePath}
								onchange={() => void updateMapping(mapping.id, { filePath: mapping.filePath })}
							>
								<option value="">Select a markdown file</option>
								{#each markdownFiles as filePath}
									<option value={filePath}>{filePath}</option>
								{/each}
							</select>
						</label>

						<label class="anki-mcq-field">
							<span>Anki deck</span>
							<select
								bind:value={mapping.deckName}
								onchange={() => void updateMapping(mapping.id, { deckName: mapping.deckName })}
							>
								<option value="">Select a deck</option>
								{#each deckNames as deckName}
									<option value={deckName}>{deckName}</option>
								{/each}
							</select>
						</label>

						<label class="anki-mcq-toggle anki-mcq-toggle--compact">
							<input
								type="checkbox"
								bind:checked={mapping.enabled}
								onchange={() => void updateMapping(mapping.id, { enabled: mapping.enabled })}
							/>
							<span>Enabled</span>
						</label>

						<div class="anki-mcq-row-actions">
							<button
								type="button"
								onclick={() => void runManualSync(mapping.filePath)}
								disabled={!mapping.filePath || !mapping.deckName}
							>
								Sync now
							</button>
							<button type="button" class="mod-warning" onclick={() => void removeMapping(mapping.id)}>
								Remove
							</button>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</section>

	{#if statusMessage}
		<p class="anki-mcq-status">{statusMessage}</p>
	{/if}

	{#if errorMessage}
		<p class="anki-mcq-error">{errorMessage}</p>
	{/if}
</div>
