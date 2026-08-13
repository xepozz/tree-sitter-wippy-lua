# tree-sitter-wippy-lua

A tree-sitter grammar for **Wippy's gradual-typed Lua** — standard Lua 5.3/5.4 plus the
type layer Wippy's `wippy lint` understands (`: T` annotations, `::` / `as` casts, `!`
non-nil assertion, `type X = …` aliases, `interface`, generics `<T>`, unions,
intersections, optionals, records, maps, arrays, function types, `keyof`/`typeof`/
`asserts`).

The type syntax is **not invented here** — it is translated from the authoritative goyacc
grammar `github.com/wippyai/go-lua` (`compiler/parse/parser.go.y`, `compiler/parse/lexer.go`,
`compiler/ast/type_ast.go`), the same parser `wippy lint` runs. Base Lua rules come from
`tree-sitter-grammars/tree-sitter-lua` (MIT); the type layer is added on top.

## Layout

```
grammar.js              the grammar (base Lua + type layer)
src/parser.c            generated (tree-sitter generate)
src/scanner.c           external scanner for [[ long strings ]] / --[[ comments ]]
                        (function prefix renamed to tree_sitter_wippy_lua_*)
bindings/go/binding.go  cgo binding: Language() unsafe.Pointer -> tree_sitter_wippy_lua()
bindings/go/verify/     standalone end-to-end parse check via go-tree-sitter
test/corpus/types.txt   corpus tests (ported from go-lua parser_test.go + real backend)
go.mod                  module github.com/xepozz/tree-sitter-wippy-lua
```

## Build & test

```bash
npm install                 # pulls tree-sitter-cli 0.24
npx tree-sitter generate    # grammar.js -> src/parser.c   (0 conflicts)
npx tree-sitter test        # corpus tests
```

Parse the whole backend and assert zero ERROR nodes (the grammar's acceptance gate):

```bash
npx tree-sitter parse -q -s '/ABS/PATH/backend/wippy/src/**/*.lua' | tail -1
# Total parses: 468; successful parses: 468; failed parses: 0; success 100.00%
```

`tree-sitter parse -q` counts a file as *failed* iff its root node `has_error()`, so
`failed parses: 0` == zero ERROR/MISSING nodes across all 468 files.

Go binding end-to-end (the exact API the Wippy runtime uses — `ts.NewLanguage(ptr)`):

```bash
cd bindings/go/verify && go run .
# has_error=false for typed samples incl. type(v), sql.as.null(), (v as any).id, generics
```

## Status vs. the task acceptance criteria

1. **Grammar parses all `backend/wippy/src/**.lua` with zero ERROR nodes — DONE.**
   468/468 files, verified. Corpus tests derived from `go-lua/compiler/parse/parser_test.go`
   (generic functions, function types, `fun(...)`, tuple returns) and real backend type
   declarations.
2. **Registered in a runtime fork, `wippy` rebuilt, container `treesitter.parse` returns
   `has_error=false` — PARTIALLY DONE.** The Go binding compiles and parses typed Lua
   `has_error=false` through `go-tree-sitter` (binding-level proof). The runtime-fork
   registration + binary rebuild + Docker swap are documented below as a proposal (they
   touch a SHA-pinned prod binary + a tracked Dockerfile — owner sign-off required).
3. **lupa rewired onto treesitter+fs — DESIGNED, not applied.** Query patterns + the Wippy
   entry shape are below; applying it edits tracked `wippy/src/**` and depends on step 2's
   binary, so it is left as a proposal.
4. **Docs — this file** (+ the pending backend-docs paragraph in the report).

## Design notes (the hard parts)

- **`type`, `as`, `readonly` are contextual keywords, not reserved.** The backend calls the
  builtin `type(x)` 648× and uses `sql.as.null()` (field named `as`). The goyacc lexer never
  reserves `type`; it reserves `as`/`interface`/… but the grammar permits them as field
  names. Here they live in `_contextual_keyword` and are aliased back to `identifier` in every
  value/field/method position, so `type(x)`, `x.type`, `x:type()`, `{type=…}`, `sql.as.null()`
  all parse as ordinary Lua while `type X = …` and `expr as T` parse as type syntax.
- **Casts** (`expr :: T`, `expr as T`, `expr !`) sit at `PREC.CAST` (above `^`), matching the
  `.y`'s `%nonassoc T2Colon` / `%left TAs TBang` (cast binds tighter than binary operators).
- **Type-expression precedence** mirrors the `.y`: optional `?` > intersection `&` > union `|`
  > conditional `extends ? :`.
- **Generics vs. comparison**: `Name<…>` prefers `generic_type` via precedence; `<` as a
  comparison operator only applies in expression context. Nested `>>` splitting is not
  implemented (no nested generics exist in the backend — add an external-scanner split if
  needed).
- **`{…}` disambiguation**: `{T}` array, `{name: T}` record, `{[K]: V}` map — resolved by the
  two declared GLR conflicts plus lookahead, exactly as the `.y` resolves them.
- Dropped vs. the `.y` because unused in the backend and conflict-prone: the `readonly`
  collection prefix, the explicit parenthesized-function-type production (replaced by a
  general `parenthesized_type`), and `>>`-splitting. All are additive to re-introduce.

## Integration proposal — step 2 (runtime fork + rebuild)

`wippyai/runtime` bakes grammars into the Go binary behind build tag `treesitter`. Register
this grammar in `runtime/runtime/lua/modules/treesitter/grammars.go`:

```go
import (
    // …existing imports…
    tswippylua "github.com/xepozz/tree-sitter-wippy-lua/bindings/go"
)

// inside NewLanguages(), append to the li slice:
{
    Name:     "wippy-lua",
    Aliases:  []string{"wippy-lua", "wippylua"},
    Language: tswippylua.Language,   // func() unsafe.Pointer — matches LanguageInfo
},
```

`bindings/go/binding.go` already returns `unsafe.Pointer`, the exact `LanguageInfo.Language`
signature. Then in the fork's root `go.mod`:

```
require github.com/xepozz/tree-sitter-wippy-lua v0.1.0
// until published, vendor the grammar or:
replace github.com/xepozz/tree-sitter-wippy-lua => ../tree-sitter-wippy-lua
```

Build: `go build -tags treesitter ./…` produces a `wippy` binary whose
`treesitter.supported_languages()` includes `wippy-lua` and where
`treesitter.parse("wippy-lua", "local function f(x: any) return x end")` returns
`has_error=false`.

**Dockerfile change (PROPOSAL — needs owner sign-off; `backend/deploy/wippy/Dockerfile`
currently downloads a SHA-pinned prebuilt release binary).** Replace the download with a
build stage that compiles the fork with `-tags treesitter` and the grammar dep, or bake the
custom binary and update the SHA checks. This is the only tracked-file change in step 2 and
should not be applied without explicit approval.

## Integration proposal — step 3 (lupa on treesitter + fs)

lupa becomes a Wippy registry entry (`process.lua`, `meta.command`,
`modules: [treesitter, fs, logger]`, run via
`wippy run -x <ns:entry> --host app.infra:cli_host --profile ops`, shape mirrors
`app.infra:clock_shift`). `fs` walks `wippy/src/**.lua`; each file is parsed with
`treesitter.parse("wippy-lua", src)` and the AST-backed rules replace lupa's hand tokenizer.
The three yaml/registry rules (`funcs-call-err`, `service-scope`, `architecture`) keep their
current logic (treesitter has no yaml grammar).

Query patterns (S-expressions for `treesitter.query("wippy-lua", …)`):

```scheme
; untyped — a parameter with no type field
(typed_parameter name: (identifier) @name . !type)

; weak-types — ': any' annotation and 'as/:: any' cast to the named type any
(_type_annotation (type_name (identifier) @t) (#eq? @t "any"))
(cast_expression type: (type_name (identifier) @t) (#eq? @t "any"))

; weak-types — 'or {}' nil-default crutch
(binary_expression operator: "or" right: (table_constructor . "{" . "}")) @orempty

; naming — parameter / local / loop identifiers (port NAME_OK / ABBREV checks in Lua)
(typed_parameter name: (identifier) @n)
(variable_declaration (variable_list (identifier) @n))
(for_numeric_clause name: (identifier) @n)
(for_generic_clause (variable_list (identifier) @n))
```

`file:line:col: [rule] message`, `--json`, the `*_test.lua` default exclusion and
`--ignore <glob>` are preserved; `make weak-types` / `make naming` shell into the container.
Applying this edits tracked `wippy/src/**` and requires step 2's binary — hence proposed, not
done.
