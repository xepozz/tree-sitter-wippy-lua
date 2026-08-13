/**
 * @file Wippy typed-Lua grammar for tree-sitter
 * @author derived from tree-sitter-grammars/tree-sitter-lua (MIT) + wippyai/go-lua type layer
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  OR: 1,
  AND: 2,
  COMPARE: 3,
  BIT_OR: 4,
  BIT_NOT: 5,
  BIT_AND: 6,
  BIT_SHIFT: 7,
  CONCAT: 8,
  PLUS: 9,
  MULTI: 10,
  UNARY: 11,
  POWER: 12,
  CAST: 13,

  T_COND: 1,
  T_UNION: 2,
  T_INTERSECT: 3,
  T_OPTIONAL: 4,
  T_PRIMARY: 5,
};

const list_seq = (rule, separator, trailing_separator = false) =>
  trailing_separator
    ? seq(rule, repeat(seq(separator, rule)), optional(separator))
    : seq(rule, repeat(seq(separator, rule)));

const optional_block = ($) => alias(optional($._block), $.block);

const name_list = ($) => list_seq(field('name', $.identifier), ',');

module.exports = grammar({
  name: 'wippy_lua',

  extras: ($) => [$.comment, /\s/],

  externals: ($) => [
    $._block_comment_start,
    $._block_comment_content,
    $._block_comment_end,

    $._block_string_start,
    $._block_string_content,
    $._block_string_end,
  ],

  supertypes: ($) => [$.statement, $.expression, $.declaration, $.variable, $._type],

  word: ($) => $.identifier,

  conflicts: ($) => [
    [$._return_tuple, $.function_type_parameter],
    [$.parenthesized_type, $.function_type_parameter],
  ],

  rules: {
    chunk: ($) =>
      seq(
        optional($.hash_bang_line),
        repeat($.statement),
        optional($.return_statement)
      ),

    hash_bang_line: (_) => /#.*/,

    _block: ($) =>
      choice(
        seq(repeat1($.statement), optional($.return_statement)),
        seq(repeat($.statement), $.return_statement)
      ),

    statement: ($) =>
      choice(
        $.empty_statement,
        $.assignment_statement,
        $.function_call,
        $.label_statement,
        $.break_statement,
        $.goto_statement,
        $.do_statement,
        $.while_statement,
        $.repeat_statement,
        $.if_statement,
        $.for_statement,
        $.type_definition,
        $.interface_definition,
        $.declaration
      ),

    return_statement: ($) =>
      seq(
        'return',
        optional(alias($._expression_list, $.expression_list)),
        optional(';')
      ),

    empty_statement: (_) => ';',

    assignment_statement: ($) =>
      seq(
        alias($._variable_assignment_varlist, $.variable_list),
        field('operator', '='),
        alias($._variable_assignment_explist, $.expression_list)
      ),
    _variable_assignment_varlist: ($) =>
      list_seq(field('name', $.variable), ','),
    _variable_assignment_explist: ($) =>
      list_seq(field('value', $.expression), ','),

    label_statement: ($) => seq('::', $.identifier, '::'),

    break_statement: (_) => 'break',

    goto_statement: ($) => seq('goto', $.identifier),

    do_statement: ($) => seq('do', field('body', optional_block($)), 'end'),

    while_statement: ($) =>
      seq(
        'while',
        field('condition', $.expression),
        'do',
        field('body', optional_block($)),
        'end'
      ),

    repeat_statement: ($) =>
      seq(
        'repeat',
        field('body', optional_block($)),
        'until',
        field('condition', $.expression)
      ),

    if_statement: ($) =>
      seq(
        'if',
        field('condition', $.expression),
        'then',
        field('consequence', optional_block($)),
        repeat(field('alternative', $.elseif_statement)),
        optional(field('alternative', $.else_statement)),
        'end'
      ),
    elseif_statement: ($) =>
      seq(
        'elseif',
        field('condition', $.expression),
        'then',
        field('consequence', optional_block($))
      ),
    else_statement: ($) => seq('else', field('body', optional_block($))),

    for_statement: ($) =>
      seq(
        'for',
        field('clause', choice($.for_generic_clause, $.for_numeric_clause)),
        'do',
        field('body', optional_block($)),
        'end'
      ),
    for_generic_clause: ($) =>
      seq(
        alias($._name_list, $.variable_list),
        'in',
        alias($._expression_list, $.expression_list)
      ),
    for_numeric_clause: ($) =>
      seq(
        field('name', $.identifier),
        field('operator', '='),
        field('start', $.expression),
        ',',
        field('end', $.expression),
        optional(seq(',', field('step', $.expression)))
      ),
    _name_list: ($) => name_list($),

    // ---- type layer: statements --------------------------------------

    // type Name <params>? = TypeExpr
    type_definition: ($) =>
      seq(
        'type',
        field('name', $.identifier),
        optional(field('type_parameters', $.type_parameters)),
        '=',
        field('value', $._type)
      ),

    // interface Name (: Ref {, Ref})? { func Name(...) : T } end
    interface_definition: ($) =>
      seq(
        'interface',
        field('name', $.identifier),
        optional(seq(':', list_seq(field('extends', $.type_name), ','))),
        repeat($.interface_method),
        'end'
      ),
    interface_method: ($) =>
      seq(
        'function',
        field('name', $.identifier),
        field('parameters', $.parameters),
        optional($._return_type_annotation)
      ),

    // ---- declarations ------------------------------------------------

    declaration: ($) =>
      choice(
        $.function_declaration,
        field(
          'local_declaration',
          alias($._local_function_declaration, $.function_declaration)
        ),
        field('local_declaration', $.variable_declaration)
      ),
    function_declaration: ($) =>
      seq('function', field('name', $._function_name), $._function_body),
    _local_function_declaration: ($) =>
      seq('local', 'function', field('name', $.identifier), $._function_body),
    _function_name: ($) =>
      choice(
        $._function_name_prefix_expression,
        alias(
          $._function_name_method_index_expression,
          $.method_index_expression
        )
      ),
    _function_name_prefix_expression: ($) =>
      choice(
        $.identifier,
        alias($._function_name_dot_index_expression, $.dot_index_expression)
      ),
    _function_name_dot_index_expression: ($) =>
      seq(
        field('table', $._function_name_prefix_expression),
        '.',
        field('field', $._field_name)
      ),
    _function_name_method_index_expression: ($) =>
      seq(
        field('table', $._function_name_prefix_expression),
        ':',
        field('method', $._field_name)
      ),

    // local typednamelist ['=' explist]
    variable_declaration: ($) =>
      seq(
        'local',
        alias($._typed_name_list, $.variable_list),
        optional(
          seq(
            field('operator', '='),
            alias($._variable_assignment_explist, $.expression_list)
          )
        )
      ),
    _typed_name_list: ($) => list_seq($._typed_name, ','),
    _typed_name: ($) =>
      seq(field('name', $.identifier), optional($._type_annotation)),

    _expression_list: ($) => list_seq($.expression, ','),

    expression: ($) =>
      choice(
        $.nil,
        $.false,
        $.true,
        $.number,
        $.string,
        $.vararg_expression,
        $.function_definition,
        $.variable,
        $.function_call,
        $.parenthesized_expression,
        $.table_constructor,
        $.binary_expression,
        $.unary_expression,
        $.cast_expression,
        $.nonnil_assertion
      ),

    // expr :: T  |  expr as T
    cast_expression: ($) =>
      prec(
        PREC.CAST,
        seq(
          field('expr', $.expression),
          field('operator', choice('::', 'as')),
          field('type', $._type)
        )
      ),
    // expr !
    nonnil_assertion: ($) =>
      prec(PREC.CAST, seq(field('expr', $.expression), '!')),

    nil: (_) => 'nil',
    false: (_) => 'false',
    true: (_) => 'true',

    number: (_) => {
      function number_literal(digits, exponent_marker, exponent_digits) {
        return choice(
          seq(digits, /U?LL/i),
          seq(
            choice(
              seq(optional(digits), optional('.'), digits),
              seq(digits, optional('.'), optional(digits))
            ),
            optional(
              seq(
                choice(
                  exponent_marker.toLowerCase(),
                  exponent_marker.toUpperCase()
                ),
                seq(optional(choice('-', '+')), exponent_digits)
              )
            ),
            optional(choice('i', 'I'))
          )
        );
      }

      const decimal_digits = /[0-9]+/;
      const decimal_literal = number_literal(
        decimal_digits,
        'e',
        decimal_digits
      );

      const hex_digits = /[a-fA-F0-9]+/;
      const hex_literal = seq(
        choice('0x', '0X'),
        number_literal(hex_digits, 'p', decimal_digits)
      );

      const bin_digits = /[01]+/;
      const bin_literal = seq(
        choice('0b', '0B'),
        choice(
          seq(bin_digits, /U?LL/i),
          seq(bin_digits, optional(choice('i', 'I')))
        )
      );

      return token(choice(decimal_literal, hex_literal, bin_literal));
    },

    string: ($) => choice($._quote_string, $._block_string),

    _quote_string: ($) =>
      choice(
        seq(
          field('start', alias('"', '"')),
          field(
            'content',
            optional(alias($._doublequote_string_content, $.string_content))
          ),
          field('end', alias('"', '"'))
        ),
        seq(
          field('start', alias("'", "'")),
          field(
            'content',
            optional(alias($._singlequote_string_content, $.string_content))
          ),
          field('end', alias("'", "'"))
        )
      ),

    _doublequote_string_content: ($) =>
      repeat1(choice(token.immediate(prec(1, /[^"\\]+/)), $.escape_sequence)),

    _singlequote_string_content: ($) =>
      repeat1(choice(token.immediate(prec(1, /[^'\\]+/)), $.escape_sequence)),

    _block_string: ($) =>
      seq(
        field('start', alias($._block_string_start, '[[')),
        field('content', alias($._block_string_content, $.string_content)),
        field('end', alias($._block_string_end, ']]'))
      ),

    escape_sequence: () =>
      token.immediate(
        seq(
          '\\',
          choice(
            /[\nabfnrtv\\'"]/,
            /z\s*/,
            /[0-9]{1,3}/,
            /x[0-9a-fA-F]{2}/,
            /u\{[0-9a-fA-F]+\}/
          )
        )
      ),

    vararg_expression: (_) => '...',

    function_definition: ($) => seq('function', $._function_body),
    _function_body: ($) =>
      seq(
        optional(field('type_parameters', $.type_parameters)),
        field('parameters', $.parameters),
        optional($._return_type_annotation),
        field('body', optional_block($)),
        'end'
      ),
    parameters: ($) => seq('(', optional($._parameter_list), ')'),
    _parameter_list: ($) =>
      choice(
        seq(
          list_seq($.typed_parameter, ','),
          optional(seq(',', $._vararg_parameter))
        ),
        $._vararg_parameter
      ),
    typed_parameter: ($) =>
      seq(field('name', $.identifier), optional($._type_annotation)),
    _vararg_parameter: ($) =>
      seq($.vararg_expression, optional($._type_annotation)),

    _prefix_expression: ($) =>
      prec(1, choice($.variable, $.function_call, $.parenthesized_expression)),

    variable: ($) =>
      choice(
        $._contextual_keyword,
        $.identifier,
        $.bracket_index_expression,
        $.dot_index_expression
      ),
    bracket_index_expression: ($) =>
      seq(
        field('table', $._prefix_expression),
        '[',
        field('field', $.expression),
        ']'
      ),
    dot_index_expression: ($) =>
      seq(
        field('table', $._prefix_expression),
        '.',
        field('field', $._field_name)
      ),

    function_call: ($) =>
      seq(
        field('name', choice($._prefix_expression, $.method_index_expression)),
        field('arguments', $.arguments)
      ),
    method_index_expression: ($) =>
      seq(
        field('table', $._prefix_expression),
        ':',
        field('method', $._field_name)
      ),
    arguments: ($) =>
      choice(
        seq('(', optional(list_seq($.expression, ',')), ')'),
        $.table_constructor,
        $.string
      ),

    parenthesized_expression: ($) => seq('(', $.expression, ')'),

    table_constructor: ($) => seq('{', optional($._field_list), '}'),
    _field_list: ($) => list_seq($.field, $._field_sep, true),
    _field_sep: (_) => choice(',', ';'),
    field: ($) =>
      choice(
        seq(
          '[',
          field('name', $.expression),
          ']',
          field('operator', '='),
          field('value', $.expression)
        ),
        seq(field('name', $._field_name), '=', field('value', $.expression)),
        field('value', $.expression)
      ),

    binary_expression: ($) =>
      choice(
        ...[
          ['or', PREC.OR],
          ['and', PREC.AND],
          ['<', PREC.COMPARE],
          ['<=', PREC.COMPARE],
          ['==', PREC.COMPARE],
          ['~=', PREC.COMPARE],
          ['>=', PREC.COMPARE],
          ['>', PREC.COMPARE],
          ['|', PREC.BIT_OR],
          ['~', PREC.BIT_NOT],
          ['&', PREC.BIT_AND],
          ['<<', PREC.BIT_SHIFT],
          ['>>', PREC.BIT_SHIFT],
          ['+', PREC.PLUS],
          ['-', PREC.PLUS],
          ['*', PREC.MULTI],
          ['/', PREC.MULTI],
          ['//', PREC.MULTI],
          ['%', PREC.MULTI],
        ].map(([operator, precedence]) =>
          prec.left(
            precedence,
            seq(
              field('left', $.expression),
              field('operator', operator),
              field('right', $.expression)
            )
          )
        ),
        ...[
          ['..', PREC.CONCAT],
          ['^', PREC.POWER],
        ].map(([operator, precedence]) =>
          prec.right(
            precedence,
            seq(
              field('left', $.expression),
              field('operator', operator),
              field('right', $.expression)
            )
          )
        )
      ),

    unary_expression: ($) =>
      prec.left(
        PREC.UNARY,
        seq(
          field('operator', choice('not', '#', '-', '~')),
          field('operand', $.expression)
        )
      ),

    // ---- type layer: type expressions --------------------------------

    _type_annotation: ($) => seq(':', field('type', $._type)),

    // returntypeannot: ':' typeexprlist | ':' '(' ')' | ':' '(' T ',' list ')'
    _return_type_annotation: ($) =>
      seq(':', field('return_type', $._return_types)),
    _return_types: ($) =>
      choice(
        $._type_list,
        alias($._return_tuple, $.tuple_type)
      ),
    _return_tuple: ($) =>
      choice(
        seq('(', ')'),
        seq('(', $._type, ',', $._type_list, ')')
      ),
    _type_list: ($) => list_seq($._type, ','),

    _type: ($) =>
      choice(
        $._simple_type,
        $.union_type,
        $.intersection_type,
        $.conditional_type
      ),

    union_type: ($) =>
      prec.left(PREC.T_UNION, seq($._type, '|', $._simple_type)),
    intersection_type: ($) =>
      prec.left(PREC.T_INTERSECT, seq($._type, '&', $._simple_type)),
    conditional_type: ($) =>
      prec.right(
        PREC.T_COND,
        seq(
          field('check', $._simple_type),
          'extends',
          field('extends', $._simple_type),
          '?',
          field('then', $._type),
          ':',
          field('else', $._type)
        )
      ),

    _simple_type: ($) => choice($._primary_type, $.optional_type),
    optional_type: ($) =>
      prec(PREC.T_OPTIONAL, seq($._simple_type, '?')),

    _primary_type: ($) =>
      choice(
        alias('nil', $.primitive_type),
        $.literal_type,
        $.type_name,
        $.generic_type,
        $.array_type,
        $.map_type,
        $.record_type,
        $.function_type,
        $.parenthesized_type,
        $.typeof_type,
        $.keyof_type,
        $.asserts_type,
        $.index_access_type
      ),

    parenthesized_type: ($) => seq('(', $._type, ')'),

    // primitive/named type, or dotted ref (a.b)
    type_name: ($) => prec(PREC.T_PRIMARY, list_seq($.identifier, '.')),

    literal_type: ($) => choice($.true, $.false, $.string, $.number),

    // Name '<' T {, T} '>'
    generic_type: ($) =>
      prec(
        PREC.T_PRIMARY + 2,
        seq(
          field('name', $.type_name),
          '<',
          field('arguments', alias($._type_list, $.type_arguments)),
          '>'
        )
      ),

    // {T}  and  primary '[]'
    array_type: ($) =>
      choice(
        seq('{', field('element', $._type), '}'),
        seq(field('element', $._primary_type), '[', ']')
      ),

    // {[K]: V}
    map_type: ($) =>
      seq(
        '{',
        '[',
        field('key', $._type),
        ']',
        ':',
        field('value', $._type),
        '}'
      ),

    // {name: T, name?: T, ...}   (also empty {})
    record_type: ($) =>
      seq(
        '{',
        optional(seq(list_seq($.record_field, ','), optional(','))),
        '}'
      ),
    record_field: ($) =>
      seq(
        field('name', $._field_name),
        choice(seq(':', field('type', $._type)), seq('?:', field('type', $._type))),
      ),

    // (params) -> ret   |   fun(params): ret   |   ((params)->ret)
    function_type: ($) =>
      prec.right(
        choice(
          seq(
            '(',
            optional($._func_type_params),
            ')',
            '->',
            field('return_type', $._func_type_return)
          ),
          seq(
            'fun',
            '(',
            optional($._func_type_params),
            ')',
            optional(seq(':', field('return_type', $._func_type_return)))
          )
        )
      ),
    _func_type_params: ($) =>
      choice(
        seq(list_seq($.function_type_parameter, ','), optional(seq(',', $._func_type_vararg))),
        $._func_type_vararg
      ),
    _func_type_vararg: ($) => seq('...', $._type),
    function_type_parameter: ($) =>
      choice(
        seq(field('name', $.identifier), ':', field('type', $._type)),
        field('type', $._type)
      ),
    _func_type_return: ($) =>
      choice(
        $._type,
        alias($._return_tuple, $.tuple_type)
      ),

    typeof_type: ($) => seq('typeof', '(', field('expr', $.expression), ')'),
    keyof_type: ($) => seq('keyof', '(', field('type', $._type), ')'),
    asserts_type: ($) =>
      prec.right(seq('asserts', field('name', $.identifier), optional(seq('is', field('type', $._type))))),

    // primary '[' T ']'
    index_access_type: ($) =>
      prec(
        PREC.T_PRIMARY + 1,
        seq(field('object', $._primary_type), '[', field('index', $._type), ']')
      ),

    // <T, U: Constraint>
    type_parameters: ($) => seq('<', list_seq($.type_parameter, ','), '>'),
    type_parameter: ($) =>
      seq(field('name', $.identifier), optional(seq(':', field('constraint', $._type)))),

    // ---- identifiers / contextual keywords ---------------------------

    identifier: (_) => {
      const identifier_start =
        /[^\p{Control}\s+\-*/%^#&~|<>=(){}\[\];:,.\\'"\d]/;
      const identifier_continue =
        /[^\p{Control}\s+\-*/%^#&~|<>=(){}\[\];:,.\\'"]*/;
      return token(seq(identifier_start, identifier_continue));
    },

    // contextual keywords usable as identifiers / field names
    _contextual_keyword: (_) =>
      choice('type', 'as', 'is', 'asserts', 'readonly', 'interface', 'keyof', 'extends'),

    // a field/method/table-key name: identifier or a contextual keyword
    _field_name: ($) => choice($.identifier, alias($._contextual_keyword, $.identifier)),

    comment: ($) =>
      choice(
        seq(
          field('start', '--'),
          field('content', alias(/[^\r\n]*/, $.comment_content))
        ),
        seq(
          field('start', alias($._block_comment_start, '[[')),
          field('content', alias($._block_comment_content, $.comment_content)),
          field('end', alias($._block_comment_end, ']]'))
        )
      ),
  },
});
