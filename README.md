# Anki Multiple Choice Sync

An Obsidian plugin that watches mapped markdown files and syncs numbered multiple choice questions into Anki through AnkiConnect.

## What it does

- Maps one or more markdown files to Anki decks.
- Parses question blocks in this format:

```md
1.Đoạn trích “...” là sự kiện trong văn kiện nào?

**A.Cương lĩnh chính trị đầu tiên**

B.Luận cương chính trị tháng 10-1930

C.Lời kêu gọi nhân dịp thành lập Đảng

D.Tác phẩm Đường Kách mệnh
```

- Uses the full question plus all available choices as the card front.
- Uses the bolded choice as the card back.
- Re-syncs after the file stops changing for the configured delay.
- Updates existing plugin-created notes and optionally deletes notes removed from the source file.

## Requirements

- Obsidian
- Anki desktop
- The AnkiConnect add-on enabled in Anki

Default AnkiConnect URL: `http://127.0.0.1:8765`

## Settings

- `AnkiConnect URL`: Where the plugin sends sync requests.
- `Idle delay before syncing after edits`: Debounce window in seconds. Default is 15.
- `Delete plugin-created notes when a mapped question is removed`: Keeps the mapped deck aligned with the source file.
- `File to deck mappings`: Repeater rows that connect one markdown file to one Anki deck.

## Commands

- `Sync active file to Anki`
- `Sync all mapped files to Anki`

## Development

```bash
npm install
npm run build
```

For watch mode:

```bash
npm run dev
```

## Notes

- The manifest id is `anki-multiple-choice-sync`. For local development, the plugin folder should use the same name.
- The plugin stores note identity with Anki tags under `anki-multiple-choice-sync`.
