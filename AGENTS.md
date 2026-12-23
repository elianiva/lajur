# Working on lajur

The laws and the game's logic are one [Blood](https://blood-lang.org) package,
`blood/`. A change is done when the laws pass.

## Checks

```sh
cd blood
blood check --all-errors
blood test
```

Both run in CI on every push, with `tools/check_citations.py`, which checks that
the article each rule names as its sanction really cites the article it names as
its duty, with the stated numbers. Run it after touching the catalogue:

```sh
.venv/bin/python tools/check_citations.py
```

`.agents/setup` installs Blood 0.0.19, the Clang and `wasm-ld` it links with, and
the web packages in a fresh orb.

## The package

- `law/` is the statutes, `game/` the drive, the world and the town. Their laws
  are in the `*_tests.blood` files beside them.
- `page.blood` and `page/town.blood` are the functions the page calls.
- Write a list or a table once. `std.Variants` lists an enum's values,
  `std.EnumTag` numbers them, and `wire.Wire` writes a value as the words the
  page reads, in the order the struct declares its fields.
- Arithmetic traps on overflow. A function that wraps on purpose says
  `@overflow(wrap)`.

## The game

`web/` is the driving game. It loads `blood/` as WebAssembly and draws what it
answers with three.js. TypeScript decides nothing, so a rule that ships is a rule
that has a law.

```sh
cd web
vp run laws              # blood test
vp run contract          # compiles the model, matches its exports to the types
vp check                 # format, lint, types
vp run layers            # the town's numbers per layer, and a flat SVG per seed
vp run plan              # the lab world's checks, and a flat plan SVG per seed
vp dev                   # serves on $PORT
```

`src/model/lajur.wasm` is compiled from the model by `vp dev`, `vp build` and
`vp run contract`. A change to the game is done when the laws pass and the page
still drives.

## Corpus

`corpus/` is generated from `laws/`. Rebuild it with
`.venv/bin/python tools/build_corpus.py` after touching the extractor, and keep
the diff, because the index carries the checksums of the PDFs.
