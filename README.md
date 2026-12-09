# Schema Sketch

Schema Sketch draws an entity-relationship diagram from [DBML](https://dbml.dbdiagram.io/docs/) text. You write the schema on the left and the diagram updates on the right. The whole app is one HTML file with no build step and no server.

This project is not affiliated with dbdiagram.io or Holistics.

## Features

- Live diagram while you type. A syntax error shows its line number, and the last valid diagram stays on screen.
- Drag tables to move them. Drag the background or scroll to pan. Pinch or Ctrl/Cmd-scroll to zoom.
- Auto-arrange and Fit buttons.
- Relationship lines connect the exact columns and are labelled `1` and `*` at each end.
- Constraint tags after each column name: `PK`, `FK`, `UQ`, `NN` (not null), `IX` (indexed) and `CK` (check). A column or table with a note shows a small mark, and the note is in the tooltip. Columns that are unique together share a numbered tag such as `UQ1`. Hold the pointer over a tag to read what it means.
- Hold the pointer over a table to highlight its relationships. Click a table to jump to its definition in the editor.
- Double-click a table to show only that table and its neighbours. **Show all tables**, or a double-click on the background, brings the rest back.
- A **Find** box, behind the magnifying glass in the toolbar, that jumps to a table or a column, in the editor and in the diagram. Type to see up to eight matches, then use the arrow keys and Enter, or click one.
- A **Warnings** list of likely design mistakes, behind the triangle icon in the toolbar. The icon shows the number of warnings. Click a warning to go to its line. The rules are:
  - a table has no primary key and no unique column
  - the two columns of a ref have different types
  - the target of a ref is not a primary key or unique
  - a table has no relationships
- `TableGroup` draws a labelled region behind its tables. Drag the region to move all of its tables together.
- A syntax error marks its line in the editor. Click the error message to go to the line.
- Export as a schema file, PostgreSQL statements, an SVG image or a PNG image.
- Save schemas as files in a folder that you choose (Chrome and Edge).
- An editor with syntax colours. The Tab key indents, and Shift+Tab removes the indent. Press Escape and then Tab to leave the editor with the keyboard. Typing `{` also writes the closing `}`, and Enter between the two opens an indented line. Enter keeps the indent of the current line.
- A divider between the editor and the diagram that you can drag. Double-click it to reset the width.
- No network connection needed. The fonts and the layout library are files in the `vendor` folder.
- Light and dark themes. Light is the default, and the moon icon in the toolbar switches. The choice is remembered.

## Run it

**In a browser.** Open `index.html`. Keep the `vendor` and `sample_schemas` folders next to it, because the page loads files from both. It needs no network connection. Diagrams autosave to the storage of that browser, so they stay on that browser and that computer.

**As a Claude artifact.** Give `index.html`, the `vendor` folder and `sample_schemas/samples.js` to Claude and ask it to publish them as an artifact with the `db`, `user` and `downloads` capabilities. Diagrams autosave to storage that is private to each signed-in viewer of that artifact.

Both modes have the same controls. The **Schemas** menu opens a schema. The **File** menu holds New, Import, the four kinds of export, and Delete.

## Where schemas are saved

In a browser, the app saves schemas in the storage of that browser. They are not files on disk, and clearing the site data of the browser deletes them.

In Chrome and Edge you can save to a folder instead. Open the **Schemas** menu and choose **Save to a folder…**. After that:

- Each schema is one `.json` file in the folder, named after the schema. A rename of the schema renames the file.
- The app copies the schemas from browser storage into the folder the first time. The copies in browser storage stay where they are.
- The app ignores other `.json` files in the folder and never overwrites a file that it did not create.
- The browser can ask for permission again on a later visit. The Schemas menu then shows a **Reconnect** entry.
- **Go back to browser storage** disconnects the folder. The files stay in the folder.

## SQL export

**File > SQL for PostgreSQL** writes `CREATE TYPE`, `CREATE TABLE`, `CREATE INDEX`, `ALTER TABLE ... ADD FOREIGN KEY` and `COMMENT ON` statements. Check constraints, composite foreign keys, and the `delete:` and `update:` settings of a ref are included. Column types and default expressions pass through as you wrote them, so write PostgreSQL types in the DBML. A many-to-many ref (`<>`) becomes a comment, because it needs a join table.

## Sample schemas

The diagram list has two groups, **My schemas** and **Samples**.

- **Samples** are the example diagrams in the `sample_schemas` folder. They are read-only templates, and you cannot delete or overwrite them.
- **My schemas** holds the diagrams that you create with New or Import.

When you change a sample, the app saves your version as a new entry under My schemas. The sample stays as it was.

To add a sample of your own, export a diagram, put the `.json` file in `sample_schemas`, and run:

```sh
node sample_schemas/build.js
```

This command rebuilds `sample_schemas/samples.js`, which is the file the page loads. A page opened from disk cannot read `.json` files directly, so the samples must reach it as a script.

The Claude artifact shows the Samples group only if `sample_schemas/samples.js` is published with the page.

## Move diagrams between copies

Saved diagrams belong to one copy of the app. To move a diagram to another browser, another computer or another Claude account:

1. Open the **File** menu and choose **Schema file**. The app saves a `.json` file with the diagram name, the DBML text and the table positions.
2. In the other copy, open the **File** menu, choose **Import…** and pick that file.

Import always adds a new diagram and never overwrites one. Import also accepts a plain DBML text file, which gets an automatic layout.

## Supported DBML

| Element | Support |
| --- | --- |
| `Table` | Name, schema prefix, alias (`as`), `headercolor` |
| Columns | Name, type, `pk` / `primary key`, `not null`, `unique`, `increment`, `default:`, inline `ref:` |
| `checks` | A `checks { }` block in a table, with `name:`, and the `check:` column setting |
| Notes | `Note:` in a table and `note:` on a table or a column. A top-level `Note` is ignored |
| `TableGroup` | A list of tables, with an optional `[color: #hex]` |
| `indexes` | Single and composite indexes, expressions in backticks, `unique`, `pk`, `name:`, `type:` |
| `Ref` | Short form and block form, with `<`, `>`, `-`, `<>`. Composite refs such as `a.(x, y) > b.(x, y)`. The `delete:` and `update:` settings |
| `Enum` | Drawn as a box that lists the values |
| `Project`, `TablePartial`, `records` | Accepted and ignored |

### Partial indexes

DBML has no syntax for a partial index, which is an index that applies only to rows that match a condition. This app uses the index note for it. A note that starts with `where` is the condition:

```
indexes {
  (team_id, person_id) [unique, note: 'where ended_at is null']
}
```

The file stays valid DBML. The diagram marks the tag with a star, such as `UQ1*`, and the tooltip shows the condition. The SQL export writes `CREATE UNIQUE INDEX ... WHERE ended_at is null`.

Known limits:

- Auto-arrange does not keep other tables out of a `TableGroup` region.
- There is no SQL import.
- The syntax colours come from pattern matching, so a column named `ref` or `table` is coloured as a keyword.

## Development

The app is in `index.html`, in two script blocks:

- `parser` holds the tokenizer, the DBML parser, the import reader and the sample schema.
- `app` holds drawing, layout, pointer handling, saving and export.

Run the parser test with Node:

```sh
node check.js
```

The test parses the sample schema and a harder schema, checks the line numbers of three syntax errors, checks the import reader and the SQL export, checks that every sample parses and that `samples.js` is up to date, and checks that the `app` script has no syntax error. It does not test the user interface.

## Status

This is an early version. Planned next steps:

1. Installation from the browser as a desktop app.

## Third-party files

The `vendor` folder holds files from other projects, each with its own license:

- `dagre.min.js` is dagre 0.8.5, under the MIT license (`vendor/dagre.LICENSE`).
- `fonts/` holds IBM Plex Sans and IBM Plex Mono, Latin characters only, under the SIL Open Font License 1.1 (`vendor/fonts/OFL.txt`).

## License

No license has been chosen yet. Until one is added, all rights are reserved.
