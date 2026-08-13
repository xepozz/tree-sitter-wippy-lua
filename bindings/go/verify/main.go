package main

import (
	"fmt"
	"os"

	ts "github.com/tree-sitter/go-tree-sitter"
	wippylua "github.com/xepozz/tree-sitter-wippy-lua/bindings/go"
)

func main() {
	samples := []string{
		"local function f(contact: any) return contact end",
		"type Contact = { name: string?, notes: string? }",
		"local function query_db<T>(db, fn: (sql.DB) -> (T?, any)): (T?, any) return fn(db) end",
		"local n = sql.as.null()\nlocal x = type(v)\nlocal r = (v as any).id",
		"local m: {[string]: string}? = nil",
	}
	lang := ts.NewLanguage(wippylua.Language())
	parser := ts.NewParser()
	defer parser.Close()
	if err := parser.SetLanguage(lang); err != nil {
		fmt.Println("SetLanguage error:", err)
		os.Exit(1)
	}
	fail := 0
	for _, s := range samples {
		tree := parser.Parse([]byte(s), nil)
		root := tree.RootNode()
		fmt.Printf("has_error=%v  root=%s\n", root.HasError(), root.Kind())
		if root.HasError() {
			fail++
		}
		tree.Close()
	}
	if fail > 0 {
		fmt.Printf("FAIL: %d samples had errors\n", fail)
		os.Exit(1)
	}
	fmt.Println("OK: all samples parsed with has_error=false")
}
