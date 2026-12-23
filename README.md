# lajur

[![laws](https://github.com/elianiva/lajur/actions/workflows/laws.yml/badge.svg)](https://github.com/elianiva/lajur)

Indonesian traffic law as named claims a build checks, next to the statutes they
come from.

## What it is

- `laws/` holds the statutes, unmodified, with checksums and download origins.
- `blood/` states what those statutes require as [Blood](https://blood-lang.org)
  tests: one per requirement, named after the requirement, each one run over
  every case it covers.
- `web/` drives the result. Its street, traffic, speed ceiling and verdict come
  from the same model, compiled to WebAssembly, so the rule that judges a player
  is the rule a law covers.

A claim that fails stops the build. A wrong speed limit, a missing
article or a penalty that drifts from the statute cannot ship quietly.

## Why

A quiz asks you to recall an article. A drive asks you to decide before you know
the answer, and the useful part comes after it: which rule you broke, which
article says so, and what the statute allows as a penalty.

That feedback needs one rule set, not two. The adjudicator returns rule ids. The
catalogue turns an id into a citation, a tier and a sanction. The explanation
reads the same catalogue, so the words on screen cannot drift from the logic
that judged.

The goal is a drive whose every verdict traces to an article, and whose every
rule has a law.

## A statute as claims

A statute is a list of requirements. So a law file is a list of claims, one per
requirement, named after what it requires:

```text
test "bike driver must wear helmet" {
    for b in [false, true] {
        assert law.rules.contains(12, law.rules.charges(law.rules.with_bike(0, b, true))) == !b
    }
}

test "a motorway is 100" {
    assert law.model.speed_limit(.Motorway) == 100
}

test "leaving a crash costs three years and 75000000" {
    assert law.rules.months_of(28) == 36
    assert law.rules.fine_of(28) == 75000000
}
```

The helmet law starts from a clean road, one motorcycle, no passenger, and then
varies the rider's helmet. Everything else stays lawful, so the verdict isolates
the one thing the rule is about. Change the speed table to 110 and
"a motorway is 100" fails. The number appears twice on purpose: once in
the table the model uses, once in a law that pins it to the statute.

Five decisions keep that shape honest:

- **Rules are data.** The catalogue owns the citation, the tier and the
  sanction. The adjudicator detects violations and returns ids, and decides
  nothing else.
- **Every rule names its article.** No article, no rule.
- **Nothing is invented.** Where the statute assigns no fine to a private
  driver, the catalogue records zero. Pasal 108 requires the left lane, and the
  criminal chapter names no fine for it, so the model says none.
- **Precedence is explicit.** An officer's direction outranks a signal, a signal
  a sign, a sign a marking, and a marking the general rule.
- **A scenario is one moment.** Following too closely and slowing before a
  hazard need time, so they stay out until a scenario can carry a trace.

### Not every provision is a duty

A statute also defines terms, sets numbers, allocates powers and states
procedures. Each category gets the representation it can support: a definition
becomes a datatype, a number a table, a procedure a step count and a deadline, a
principle nothing at all. `docs/taxonomy.md` lists the twelve categories and why
they differ.

### The text is the source of record

`corpus/` indexes every provision by instrument, article, ayat and page. It is
how a claim leads back to the page that states it. The model never reads it, so
the index cannot change a verdict. `corpus/README.md` covers the rebuild, the
OCR step for the instruments without a text layer, and the extractor's
guarantees.

## The drive

`web/` is where the model is felt. `index.html` drives through the generated
world: an endless lattice of arterials and collectors, cut into cells of
kampung, ruko rows, sawah and civic courts. The car drives the main roads:
arterials, undivided with two lanes each way, and collectors with one lane
each way. In the last hundred metres before a crossing, the indicator chooses
the road: left, right, or straight on with no signal. Away from a crossing, a
tap up to sixty metres before a lokal street's mouth turns the car into the
kampung, at 30 km/h: the indicator picks each junction, a dead end is a
turning circle, and a mouth onto a main road turns out, left unless signalled
right.

Every cell is a function of (seed, i, j), so a worker makes the cells near the
car and the crossing ahead before the car gets there. `blood/draw/` turns each
into triangles for the ground and a place for every building and tree, and the
page drops the cells left behind.

Speed, lanes, lane changes, the gap to the car ahead and the verdict belong to
`blood/game/drive.blood`. The town's lattice and what stands on it are
`blood/game/town/`, six layers that each import only the ones beneath them.
`blood/page.blood` and `blood/page/town.blood` are the functions the page calls.
`blood/draw/model/` builds every building, tree, vehicle and person. The
TypeScript in `web/src/` reads the result and draws it with three.js.

A crash ends the run: the panel lists each rule broken with its article and its
fine, or says that no article was broken.

`town.html` lays the model out instead of driving it: a warped lattice of
streets, framed whole. Geometry decides each junction's shape and duty, because
a T on a bend is a skew T and a T on a straight is a perpendicular one. A law
bounds the town's tightest bend from three numbers instead of sampling
geometry.

`lab.html` shows the kit: every building, vehicle and street element on a shelf,
the town again, and the toon looks, with the knobs that tune them.

## The model

`blood/law/rules.blood` holds three things:

- **Scenario.** Six records — road, load, equipment, motion, priority, papers —
  plus an act: the posted duty, the manoeuvre, and the facts a single rule reads.
- **Catalogue.** One entry per rule, each carrying `tier`, `months`, `days`,
  `fine`, the article that imposes the duty and the article that punishes
  breaking it.
- **Adjudicator.** `charges(scenario)` returns violated rule ids in ascending
  order, and nothing else.

`blood/law/model.blood` adds the vocabulary those rules share: instruments, speed by
zone, sign families and duties, licence classes and validity, road classes.

The catalogue is about a driver in a moment. The other instruments say what a
moment cannot, so each has its own module and its own laws:

| Module | Instrument | What the laws state |
| --- | --- | --- |
| `signs.blood` | PM 13/2014 | Every coded sign, and the duty each prohibition and command sign posts |
| `network.blood` | PP 79/2013, PM 111/2015, PM 13/2014 | Road functions, class dimensions, grounds for lowering a limit, sign placement |
| `licence.blood` | Perpol 5/2021 | Requirements, health checks, test stages, pass mark, retakes, validity |
| `vehicle.blood` | UU 22/2009 | Type test, periodic test, the kit, the technical items |
| `safety.blood` | PP 37/2017 | Pillars, plan periods, the elements of a safety system |
| `service.blood` | PP 30/2021, UU 22/2009 | Traffic impact analysis, terminals, papers, insurance |
| `works.blood` | UU 28/2014 | Copyright terms, and why a statute carries none |

`blood/law/laws_tests.blood` states every law. `docs/model.md` covers the catalogue rule by rule, and
`docs/taxonomy.md` holds the current counts.

```text
laws/     the statutes, unmodified, with checksums and sources
corpus/   every provision indexed by article, ayat and page
blood/    the model, the game's logic and the laws of both
web/      the game: the same model as WebAssembly, drawn with three.js
docs/     categories, the model, known gaps
tools/    the extractor that builds corpus/
```

## Checks

The laws and the game's model are one Blood package. A change is done when the
laws pass.

```sh
cd blood
blood check --all-errors
blood test
```

`.agents/setup` installs Blood, and the Clang and `wasm-ld` it links with, for a
fresh orb. CI runs both commands on every push.

A law ranges over a type with few values, such as a `bool` or a lane, and its
test walks all of them: `@derive(std.Variants)` lists the values, so a new
variant is covered as soon as it is declared.

`tools/check_citations.py` runs with the laws. It reads the catalogue against
the corpus and fails when the article that punishes a rule does not cite the
article that imposes it, or states other numbers:

```sh
.venv/bin/python tools/check_citations.py
```

The page has its own build checks:

```sh
cd web
vp run laws      # blood test
vp run contract  # compiles the model and matches its exports to the page's types
vp check         # format, lint, types
vp dev           # serves on $PORT
```

`web/src/model/lajur.wasm` is compiled from `blood/`, so it is not in Git. A rule
that would live in `web/src/` belongs in the model, with a law next to it.

## What the checks cover

Covered by the laws: every scenario rule's condition, every sanction the
catalogue states, every numeric table the statutes set, procedure deadlines,
competence rules, class and licence boundaries, every coded sign in PM 13/2014,
every prohibition and command sign's operative rule, the road generator's
bounds, the town's junction duties, and a golden corpus of scenarios whose
verdicts must not change.

Not covered:

- **Legal reading.** The model encodes the plain text of the cited articles. It
  is not legal advice, and it does not resolve conflicting local practice.
- **Sequence.** A scenario is one moment. Following too closely, and whether a
  driver braked early enough for a hazard, need time; the grounds to slow are
  stated (rule 55), the timing is not.
- **Unbounded counts.** The passenger law checks the range the scenarios use, not
  every number.
- **Markings.** Pasal 106 ayat (4) huruf b is rule 9, but its instrument,
  PM 34/2014 tentang Marka Jalan, is not in the corpus yet.
- **Slowing for a warning sign.** Pasal 116 ayat (1) needs a duty on the
  warning table, which carries none: a warning sign only warns here.
- **Local rules.** Provincial and municipal regulations add signs and limits.
  They are out of scope until the rule package has a jurisdiction field.
- **Values printed on a leaf.** A length, height, width, following distance or
  speed sign carries its number on the leaf. The model records a variable sign
  with a limit of zero, and charges nothing until a scenario supplies the value.
- **Principles and transitions.** *Asas*, *tujuan*, effective dates and repeal
  state no requirement a moment can break. See `docs/taxonomy.md`.

## Direction

- **A clock.** Rule packages with an effective window, so an amendment re-dates
  a rule instead of rewriting it.
- **A trace.** A scenario that carries its history, so following distance and
  the timing of a brake can be stated at all.
- **Jurisdictions.** A jurisdiction field, and rule packages that override the
  national text, for the provincial and municipal signs and limits.
- **The town, driven.** The lattice is laid out and drawn. Driving it turns the
  junction geometry into a curriculum.
- **The teaching loop.** Short situations inside the drive, each ending in a
  verdict with the article, and a pre/post quiz that shows whether it taught
  anything.

## Sources

The PDFs are stored unmodified. `laws/README.md` gives pages, checksums,
download origins and the first-page check for each one.

| Instrument | File |
| --- | --- |
| UU 22/2009 | `laws/uu-22-2009-lalu-lintas-dan-angkutan-jalan.pdf` |
| PP 30/2021 | `laws/pp-30-2021-penyelenggaraan-llaj.pdf` |
| PP 37/2017 | `laws/pp-37-2017-keselamatan-llaj.pdf` |
| PP 79/2013 | `laws/pp-79-2013-jaringan-llaj.pdf` |
| PM 13/2014 | `laws/pm-13-2014-rambu-lalu-lintas.pdf` |
| PM 111/2015 | `laws/pm-111-2015-batas-kecepatan.pdf` |
| Perpol 5/2021 | `laws/perpol-5-2021-sim.pdf` |
| UU 28/2014 | `laws/uu-28-2014-hak-cipta.pdf` |

## Reuse

The PDFs are statutes and regulations. Under Pasal 42 of UU 28/2014 they carry
no copyright, and they are stored here unmodified. Code in this repository is
MIT.

This project is not affiliated with, endorsed by, or connected to POLRI,
Korlantas, or Kementerian Perhubungan. Do not use their logos or present the
model as official guidance.
