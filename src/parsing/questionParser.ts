import type { ParseResult, ParsedChoice, ParsedQuestion } from "../types";

const QUESTION_START_PATTERN = /^(?:câu\s*)?(\d+)\s*\\?[.:]\s*(.+)$/i;
const OPTION_PATTERN = /^([A-D])[.)]\s*(.*)$/i;

interface RawQuestionBlock {
	number: string;
	lines: string[];
}

export function parseMultipleChoiceQuestions(source: string): ParseResult {
	const blocks = collectBlocks(source);
	const questions: ParsedQuestion[] = [];
	const errors: ParseResult["errors"] = [];

	for (const block of blocks) {
		try {
			questions.push(parseBlock(block));
		} catch (error) {
			errors.push({
				questionNumber: block.number,
				message: error instanceof Error ? error.message : String(error),
			});
		}
	}

	return { questions, errors };
}

function collectBlocks(source: string): RawQuestionBlock[] {
	const normalized = preprocessSource(source);
	const lines = normalized.split("\n");
	const blocks: RawQuestionBlock[] = [];
	let currentBlock: RawQuestionBlock | null = null;

	for (const line of lines) {
		const trimmed = line.trim();
		const questionMatch = normalizeMarkdownMarkers(trimmed).match(QUESTION_START_PATTERN);
		if (questionMatch) {
			const number = questionMatch[1];
			const prompt = questionMatch[2];
			if (!number || !prompt) {
				throw new Error("Encountered an invalid question header.");
			}

			if (currentBlock) {
				blocks.push(currentBlock);
			}

			currentBlock = {
				number,
				lines: [prompt],
			};
			continue;
		}

		if (currentBlock) {
			currentBlock.lines.push(line);
		}
	}

	if (currentBlock) {
		blocks.push(currentBlock);
	}

	return blocks;
}

function parseBlock(block: RawQuestionBlock): ParsedQuestion {
	const promptLines: string[] = [];
	const optionEntries: ChoiceCandidate[] = [];
	let currentOptionLine: string | null = null;

	for (const rawLine of block.lines) {
		const trimmed = rawLine.trim();
		if (!trimmed) {
			continue;
		}

		if (isOptionStart(trimmed)) {
			if (currentOptionLine) {
				optionEntries.push(parseChoice(currentOptionLine, block.number));
			}

			currentOptionLine = trimmed;
			continue;
		}

		if (currentOptionLine) {
			currentOptionLine = `${currentOptionLine} ${trimmed}`;
			continue;
		}

		promptLines.push(trimmed);
	}

	if (currentOptionLine) {
		optionEntries.push(parseChoice(currentOptionLine, block.number));
	}

	if (promptLines.length === 0) {
		throw new Error(`Question ${block.number} is missing a prompt.`);
	}

	if (optionEntries.length < 2 || optionEntries.length > 4) {
		throw new Error(`Question ${block.number} must contain between two and four choices.`);
	}

	const answer = resolveAnswer(optionEntries, block.number);
	const choices = optionEntries.map((entry) => ({
		label: entry.label,
		text: entry.text,
		isAnswer: entry.label === answer.label && entry.text === answer.text,
	}));
	const answerChoice = choices.find((choice) => choice.isAnswer);
	if (!answerChoice) {
		throw new Error(`Question ${block.number} does not have a resolved answer choice.`);
	}

	return {
		number: block.number,
		prompt: promptLines.join(" "),
		choices,
		answer: answerChoice,
	};
}

function isOptionStart(line: string): boolean {
	return OPTION_PATTERN.test(normalizeMarkdownMarkers(line));
}

interface ChoiceCandidate {
	label: ParsedChoice["label"];
	text: string;
	isFullyBold: boolean;
	hasBoldMarkers: boolean;
}

function parseChoice(line: string, questionNumber: string): ChoiceCandidate {
	const isFullyBold = isFullyBoldLine(line);
	const hasBoldMarkers = line.includes("**");
	const normalized = normalizeMarkdownMarkers(line);
	const match = normalized.match(OPTION_PATTERN);

	if (!match) {
		throw new Error(`Question ${questionNumber} has an invalid choice line: ${line}`);
	}

	const label = match[1];
	const text = match[2];
	if (!label || !text) {
		throw new Error(`Question ${questionNumber} has an incomplete choice line: ${line}`);
	}

	return {
		label: label.toUpperCase() as ParsedChoice["label"],
		text: text.trim(),
		isFullyBold,
		hasBoldMarkers,
	};
}

function normalizeMarkdownMarkers(line: string): string {
	return line.replace(/\*\*/g, "");
}

function isFullyBoldLine(line: string): boolean {
	return line.startsWith("**") && line.endsWith("**");
}

function resolveAnswer(choices: ChoiceCandidate[], questionNumber: string): ChoiceCandidate {
	const fullyBoldChoices = choices.filter((choice) => choice.isFullyBold);
	if (fullyBoldChoices.length === 1) {
		return fullyBoldChoices[0]!;
	}

	if (fullyBoldChoices.length > 1) {
		throw new Error(`Question ${questionNumber} must mark exactly one fully bold answer line.`);
	}

	const partiallyBoldChoices = choices.filter((choice) => choice.hasBoldMarkers);
	if (partiallyBoldChoices.length === 1) {
		return partiallyBoldChoices[0]!;
	}

	if (partiallyBoldChoices.length > 1) {
		throw new Error(
			`Question ${questionNumber} has multiple bold choices. Wrap the entire correct line in ** ** to disambiguate.`,
		);
	}

	throw new Error(`Question ${questionNumber} must mark one answer with **bold**.`);
}

function preprocessSource(source: string): string {
	return source
		.replace(/\r/g, "")
		.replace(/\*\*\*\*(?=(?:[A-D][.)]|(?:[Cc]âu\s*)?\d+\s*\\?[.:]))/g, "**\n**")
		.replace(/(\*\*[^*\n]+?\*\*)\s+(?=\*\*(?:[Cc]âu\s*)?\d+\s*\\?[.:])/g, "$1\n");
}
