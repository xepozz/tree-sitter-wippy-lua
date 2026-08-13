module verify

go 1.23.5

require (
	github.com/tree-sitter/go-tree-sitter v0.25.0
	github.com/xepozz/tree-sitter-wippy-lua v0.0.0
)

require github.com/mattn/go-pointer v0.0.1 // indirect

replace github.com/xepozz/tree-sitter-wippy-lua => ../../..
