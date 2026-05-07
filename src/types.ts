export interface ParsedChoice {
	label: "A" | "B" | "C" | "D";
	text: string;
	isAnswer: boolean;
}

export interface ParsedQuestion {
	number: string;
	prompt: string;
	choices: ParsedChoice[];
	answer: ParsedChoice;
}

export interface ParseError {
	questionNumber: string;
	message: string;
}

export interface ParseResult {
	questions: ParsedQuestion[];
	errors: ParseError[];
}

export interface SyncSummary {
	filePath: string;
	created: number;
	updated: number;
	deleted: number;
	total: number;
	deckName: string;
	skipped: number;
	errors: ParseError[];
}
