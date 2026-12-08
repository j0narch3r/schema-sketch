# Schema Sketch

Schema Sketch draws an entity-relationship diagram from [DBML](https://dbml.dbdiagram.io/docs/) text. You write the schema on the left and the diagram updates on the right. The whole app is one HTML file with no build step and no server.

This project is not affiliated with dbdiagram.io or Holistics.

## Features

- Live diagram while you type. A syntax error shows its line number, and the last valid diagram stays on screen.
- Drag tables to move them. Drag the background or scroll to pan. Pinch or Ctrl/Cmd-scroll to zoom.
- Auto-arrange and Fit buttons.
- Relationship lines connect the exact columns and are labelled `1` and `*` at each end.
- Light and dark themes that follow the system setting.

## Run it

**In a browser.** Open `index.html`. The page needs a network connection the first time, because it loads the dagre layout library and the fonts from a CDN. Diagrams autosave to the storage of that browser, so they stay on that browser and that computer.

**As a Claude artifact.** Give `index.html` to Claude and ask it to publish the file as an artifact with the `db`, `user` and `downloads` capabilities. Diagrams autosave to storage that is private to each signed-in viewer of that artifact.

Both modes have the same controls: a list of saved diagrams, New, Delete, Save SVG and Save PNG.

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

1. Press **Export**. The app saves a `.json` file with the diagram name, the DBML text and the table positions.
2. In the other copy, press **Import** and choose that file.

Import always adds a new diagram and never overwrites one. Import also accepts a plain DBML text file, which gets an automatic layout.

## Supported DBML

| Element | Support |
| --- | --- |
| `Table` | Name, schema prefix, alias (`as`), `headercolor` |
| Columns | Name, type, `pk` / `primary key`, inline `ref:` |
| `Ref` | Short form and block form, with `<`, `>`, `-`, `<>` |
| `Enum` | Drawn as a box that lists the values |
| `Project`, `TableGroup`, `Note`, `indexes`, `checks`, `records` | Accepted and ignored |

Known limits:

- A composite ref such as `a.(x, y)` draws a line to the first column only.
- There is no SQL import or export.
- The editor is a plain text area with no syntax highlighting.

## Development

The app is in `index.html`, in two script blocks:

- `parser` holds the tokenizer, the DBML parser, the import reader and the sample schema.
- `app` holds drawing, layout, pointer handling, saving and export.

Run the parser test with Node:

```sh
node check.js
```

The test parses the sample schema and a harder schema, checks the line numbers of three syntax errors, checks the import reader, checks that every sample parses and that `samples.js` is up to date, and checks that the `app` script has no syntax error. It does not test the user interface.

## Status

This is an early version. Planned next steps:

1. Local copies of dagre and the fonts, so the page works offline.
2. Installation from the browser as a desktop app.

## License

No license has been chosen yet. Until one is added, all rights are reserved.
