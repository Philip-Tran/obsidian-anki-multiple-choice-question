import { App, TFile } from "obsidian";
import { AnkiConnectClient, type AnkiNoteInfo } from "../anki/ankiConnect";
import { NOTE_MODEL_NAME, PLUGIN_TAG } from "../constants";
import { parseMultipleChoiceQuestions } from "../parsing/questionParser";
import type { FileDeckMapping, PluginSettings } from "../settings";
import type { ParseError, ParsedQuestion, SyncSummary } from "../types";
import { escapeHtml } from "../utils/html";
import { createStableHash } from "../utils/hash";

const CARD_TAG_PREFIX = `${PLUGIN_TAG}::card::`;
const FILE_TAG_PREFIX = `${PLUGIN_TAG}::file::`;

export class SyncService {
	constructor(
		private readonly app: App,
		private readonly getSettings: () => PluginSettings,
	) {}

	async getDeckNames(): Promise<string[]> {
		const client = this.createClient();
		const deckNames = await client.deckNames();
		return deckNames.sort((left, right) => left.localeCompare(right));
	}

	async syncFile(filePath: string): Promise<SyncSummary> {
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile) || file.extension !== "md") {
			throw new Error(`Mapped file not found: ${filePath}`);
		}

		const mapping = this.getSettings().mappings.find(
			(candidate) => candidate.enabled && candidate.filePath === filePath && candidate.deckName.length > 0,
		);

		if (!mapping) {
			throw new Error(`No enabled deck mapping found for ${filePath}`);
		}

		const content = await this.app.vault.cachedRead(file);
		const parseResult = parseMultipleChoiceQuestions(content);
		const questions = parseResult.questions;
		const client = this.createClient();
		const fileTag = buildFileTag(mapping);
		const existingNoteIds = await client.findNotes(`tag:${fileTag}`);
		const existingNotes = await client.notesInfo(existingNoteIds);
		const existingByCardTag = indexNotesByCardTag(existingNotes);
		const existingCardIds = existingNotes.flatMap((note) => note.cards);
		const seenNoteIds = new Set<number>();

		await client.changeDeck(existingCardIds, mapping.deckName);

		markErroredQuestionsAsSeen(parseResult.errors, existingByCardTag, mapping, seenNoteIds);

		let created = 0;
		let updated = 0;

		for (const question of questions) {
			const front = buildFront(question);
			const back = buildBack(question);
			const cardTag = buildCardTag(mapping, question.number);
			const existingNote = existingByCardTag.get(cardTag);

			if (!existingNote) {
				const addedNoteId = await client.addNote({
					deckName: mapping.deckName,
					modelName: NOTE_MODEL_NAME,
					fields: {
						Front: front,
						Back: back,
					},
					tags: [PLUGIN_TAG, fileTag, cardTag],
				});

				if (addedNoteId === null) {
					throw new Error(`Anki rejected question ${question.number} in ${filePath}.`);
				}

				created += 1;
				continue;
			}

			seenNoteIds.add(existingNote.noteId);
			const currentFront = existingNote.fields.Front?.value ?? "";
			const currentBack = existingNote.fields.Back?.value ?? "";

			if (currentFront !== front || currentBack !== back) {
				await client.updateNoteFields(existingNote.noteId, {
					Front: front,
					Back: back,
				});
				updated += 1;
			}
		}

		const deleteMissingNotes = this.getSettings().deleteMissingNotes;
		const deletedNoteIds = deleteMissingNotes
			? existingNotes
				.filter((note) => !seenNoteIds.has(note.noteId))
				.map((note) => note.noteId)
			: [];

		if (deletedNoteIds.length > 0) {
			await client.deleteNotes(deletedNoteIds);
		}

		return {
			filePath,
			deckName: mapping.deckName,
			created,
			updated,
			deleted: deletedNoteIds.length,
			total: questions.length,
			skipped: parseResult.errors.length,
			errors: parseResult.errors,
		};
	}

	private createClient(): AnkiConnectClient {
		return new AnkiConnectClient(this.getSettings().ankiConnectUrl);
	}
}

function buildFront(question: ParsedQuestion): string {
	const prompt = `${question.number}.${escapeHtml(question.prompt)} <br>`;
	const choices = question.choices
		.map((choice) => `${choice.label}.${escapeHtml(choice.text)} <br>`)
		.join("\n\n");

	return `${prompt}\n${choices}`;
}

function buildBack(question: ParsedQuestion): string {
	return `${question.answer.label}.${escapeHtml(question.answer.text)}`;
}

function buildFileTag(mapping: FileDeckMapping): string {
	return `${FILE_TAG_PREFIX}${createStableHash(mapping.id)}`;
}

function buildCardTag(mapping: FileDeckMapping, questionNumber: string): string {
	return `${CARD_TAG_PREFIX}${createStableHash(`${mapping.id}:${questionNumber}`)}`;
}

function indexNotesByCardTag(notes: AnkiNoteInfo[]): Map<string, AnkiNoteInfo> {
	const indexed = new Map<string, AnkiNoteInfo>();

	for (const note of notes) {
		const cardTag = note.tags.find((tag) => tag.startsWith(CARD_TAG_PREFIX));
		if (cardTag) {
			indexed.set(cardTag, note);
		}
	}

	return indexed;
}

function markErroredQuestionsAsSeen(
	errors: ParseError[],
	existingByCardTag: Map<string, AnkiNoteInfo>,
	mapping: FileDeckMapping,
	seenNoteIds: Set<number>,
) {
	for (const error of errors) {
		const cardTag = buildCardTag(mapping, error.questionNumber);
		const existingNote = existingByCardTag.get(cardTag);
		if (existingNote) {
			seenNoteIds.add(existingNote.noteId);
		}
	}
}
