# QueryFlow

[Open QueryFlow in your browser](https://rithwiknayak17.github.io/QueryFlow/)

QueryFlow visualizes SQLite queries step by step. Compare input and output tables, follow rows through joins and filters, and inspect SQLite's query plan.

## Quick start

Install Node.js 24 or later, then run these commands from the project folder.

```sh
npm ci
npm run build
```

Open the generated `dist/QueryFlow.html` in Chrome. This standalone file bundles the SQLite engine, editor, icons and fonts. It works offline without a server.

Choose an example or write SQLite in the editor. Use Ctrl+Enter (⌘+Enter on Mac) to run. Select a clause or press Play. Click an input or output heading to inspect rows. **View final result** includes a CSV export and SQLite's query plan when available.

## Practice with a question

Choose **Paste question** and paste a textbook schema with numbered exercises, or choose **Try bank example**. For example, try this exercise.

```text
STUDENT(Student_id, Name, Age)
COURSE(Course_id, Title)
ENROLLMENT(Student_id, Course_id)

1. Which students are enrolled in more than one course?
2. Which courses have no students?
```

Choose **Preview tables** to check the sample rows, keys and types. **Create practice database** opens a blank SQL editor. Use the arrows to move between questions. Each question has its own draft and all questions use the same database. **Restore rows** rebuilds the practice data without clearing your drafts. **Exit practice** returns to your main database. To return later, use **Paste question → Resume practice**.

The generator runs locally and saves one practice set in your browser. It recognizes `TABLE(column, ...)` notation, simple type hints, and common key names. For best results, give related keys the same name. It uses naming rules and clues from the question to make synthetic rows. Check the preview and use **Edit rows** for conditions it missed. Include explicit definitions even when the question also contains prose. Pasted text is never run as SQL.

### Check an answer

Write one statement for the selected question and choose **Check answer**. Use **Show hint** and **Next hint** for clues without seeing solution SQL or expected rows. **Run query** still visualizes your statement and applies any writes to the practice database.

The checker runs SQLite locally on fresh copies of the original generated data and a second dataset with changed relationships, ties or boundary values. Your edits and earlier deletions have no effect on grading. It compares values and duplicates, allows aliases and different row orders, and checks the remaining records for a deletion. A passing query could still fail on other inputs.

Grading recognizes the five bank exercises, the student examples above and common single-table questions such as “Count students” or “List names of students with age at least 20”. For the bank exercise, the highest deposit means the highest individual account balance. You can choose any one city present in the generated branches for the deletion. Other wording may get a SQLite execution check only. QueryFlow explicitly labels those attempts as ungraded.

## Execution model

- SQLite runs the submitted SQL in a web worker. The final result comes from the submitted statement. All statements in a script run in order, and the last statement is visualized.
- The logical sequence uses additional SQLite queries for the outer clauses. For grouped results, `group_size` counts the rows contributing to each group. Subqueries run inside their containing expressions. These tables illustrate SQL semantics. The optimizer may use a different physical order.
- Lines match displayed values, including matching prefixes for joins and verified group sizes for simple groups. A general arrow appears when row correspondence is unclear. Unordered rows and ties may differ across executions.
- Unsupported decompositions fall back to the plan and result. Common single-table writes include snapshots from immediately before and after the statement. SQL scripts with incomplete transactions or errors leave the stored database unchanged.
- The main database is saved in IndexedDB when browser storage is available. Use **Edit data → Reset data** to restore the sample. Open the same file in the same browser profile to return to your data. Temporary objects last one run.
- Each diagram previews eight rows. Expanded tables and CSV export include the first 5,000 rows per step. The data editor loads the first 500 rows per table. Execution stops after 30 seconds.

## Development

Use Node.js 24 or later with npm. Run `npm ci`, then `npm run dev`. Run `npm test` for the SQLite tests and `npm run build` for type checking and bundling. The build generates a site in `dist` and a self-contained copy in `dist/QueryFlow.html`. After building, run `node tests/browser.mjs` and `node tests/practice-browser.mjs` to exercise the standalone file in temporary Chrome profiles.

Each push to `main` runs the tests and production build in GitHub Actions. When both pass, GitHub Pages publishes the contents of `dist`.
