package sql_parse

import "testing"

// TestValidateStatement 覆盖常见 SQL 结构与校验错误提示。
func TestValidateStatement(t *testing.T) {
	tests := []struct {
		name string
		sql  string
		want string
	}{
		{name: "empty", sql: "", want: "SQL 不能为空"},
		{name: "only terminator", sql: " ; ; ", want: "SQL 不能为空"},
		{name: "select", sql: "SELECT * FROM users"},
		{name: "select with terminator", sql: "select id from users;"},
		{name: "with select", sql: "WITH t AS (SELECT 1) SELECT * FROM t"},
		{name: "show", sql: "SHOW TABLES"},
		{name: "insert", sql: "INSERT INTO users VALUES (1)"},
		{name: "insert missing into", sql: "INSERT users VALUES (1)", want: "INSERT 语句缺少 INTO"},
		{name: "update", sql: "UPDATE users SET name = 'a'"},
		{name: "update missing set", sql: "UPDATE users", want: "UPDATE 语句缺少 SET"},
		{name: "delete", sql: "DELETE FROM users"},
		{name: "delete missing from", sql: "DELETE users", want: "DELETE 语句缺少 FROM"},
		{name: "unclosed quote", sql: "SELECT 'abc", want: "SQL 存在未闭合的引号"},
		{name: "unbalanced parentheses", sql: "SELECT (1", want: "SQL 括号不匹配"},
		{name: "extra closing parenthesis", sql: "SELECT 1)", want: "SQL 括号不匹配"},
		{name: "unclosed block comment", sql: "SELECT /* comment", want: "SQL 注释未闭合"},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			err := ValidateStatement(test.sql)
			if test.want == "" {
				if err != nil {
					t.Fatalf("expected valid SQL, got error: %v", err)
				}
				return
			}
			if err == nil || err.Error() != test.want {
				t.Fatalf("expected error %q, got %v", test.want, err)
			}
		})
	}
}
