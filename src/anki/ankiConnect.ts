import { requestUrl } from "obsidian";
import { ANKI_CONNECT_API_VERSION } from "../constants";

interface AnkiConnectEnvelope<Result> {
	result: Result;
	error: string | null;
}

interface AnkiFieldValue {
	order: number;
	value: string;
}

export interface AnkiNoteInfo {
	noteId: number;
	modelName: string;
	tags: string[];
	cards: number[];
	fields: Record<string, AnkiFieldValue>;
}

interface AddNotePayload {
	deckName: string;
	modelName: string;
	fields: Record<string, string>;
	tags: string[];
}

export class AnkiConnectClient {
	constructor(private readonly baseUrl: string) {}

	async deckNames(): Promise<string[]> {
		return this.invoke<string[]>("deckNames");
	}

	async findNotes(query: string): Promise<number[]> {
		return this.invoke<number[]>("findNotes", { query });
	}

	async notesInfo(notes: number[]): Promise<AnkiNoteInfo[]> {
		if (notes.length === 0) {
			return [];
		}

		return this.invoke<AnkiNoteInfo[]>("notesInfo", { notes });
	}

	async addNote(note: AddNotePayload): Promise<number | null> {
		return this.invoke<number | null>("addNote", {
			note: {
				...note,
				options: {
					allowDuplicate: true,
				},
			},
		});
	}

	async updateNoteFields(id: number, fields: Record<string, string>): Promise<void> {
		await this.invoke("updateNoteFields", {
			note: {
				id,
				fields,
			},
		});
	}

	async changeDeck(cards: number[], deck: string): Promise<void> {
		if (cards.length === 0) {
			return;
		}

		await this.invoke("changeDeck", { cards, deck });
	}

	async deleteNotes(notes: number[]): Promise<void> {
		if (notes.length === 0) {
			return;
		}

		await this.invoke("deleteNotes", { notes });
	}

	private async invoke<Result>(action: string, params?: Record<string, unknown>): Promise<Result> {
		let envelope: AnkiConnectEnvelope<Result>;

		try {
			const response = await requestUrl({
				url: this.baseUrl,
				method: "POST",
				contentType: "application/json",
				body: JSON.stringify({
					action,
					version: ANKI_CONNECT_API_VERSION,
					params,
				}),
			});

			envelope = response.json as AnkiConnectEnvelope<Result>;
		} catch (error) {
			const message = error instanceof Error ? ` ${error.message}` : "";
			throw new Error(
				`Could not reach AnkiConnect at ${this.baseUrl}. Is Anki running with the add-on enabled?${message}`,
			);
		}

		if (envelope.error) {
			throw new Error(`AnkiConnect ${action} failed: ${envelope.error}`);
		}

		return envelope.result;
	}
}
